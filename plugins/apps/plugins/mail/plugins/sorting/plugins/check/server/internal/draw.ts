import { and, asc, desc, eq, isNotNull, isNull, or, sql } from "drizzle-orm";
import { db } from "@plugins/database/server";
import { _mailAccounts } from "@plugins/apps/plugins/mail/plugins/cache/server";
import { _mailMessageSorts } from "@plugins/apps/plugins/mail/plugins/sorting/server";
import {
  isSortable,
  type MailBundleId,
  type MailFact,
  type MailSortBy,
} from "@plugins/apps/plugins/mail/plugins/sorting/core";
import type { ThreadSummary } from "@plugins/apps/plugins/mail/plugins/provider/core";
import { serverDateFormatter } from "@plugins/fields/plugins/date/plugins/format/server";
import {
  factText,
  pickSample,
  type ResortState,
  type SortCheckStatus,
} from "../../core";
import {
  _mailSortCheckDraws,
  _mailSortCheckPool,
  _mailSortReviews,
} from "./tables";

// The sample's store (design §5): a draw lists the Inbox's newest threads
// (the pool), each is read in full and its newest received message sorted,
// and once none of them is still sorting the sample is picked from them.

/** A draw is refused: one is there already, or Mail has no account. */
export class SortCheckRefusal extends Error {
  constructor(
    readonly code: "exists" | "no-account",
    message: string,
  ) {
    super(message);
    this.name = "SortCheckRefusal";
  }
}

/** The account Mail serves (its one `mail_accounts` row), or null before Mail was opened. */
export async function mailAccountId(): Promise<string | null> {
  const [a] = await db.select({ id: _mailAccounts.id }).from(_mailAccounts);
  return a?.id ?? null;
}

/**
 * Starts a draw for the account Mail serves. `replace`: the sample there
 * (and its answers) goes first; otherwise one there is refused.
 */
export async function startDraw(replace: boolean): Promise<string> {
  const accountId = await mailAccountId();
  if (accountId === null)
    throw new SortCheckRefusal(
      "no-account",
      "Mail has no account yet: open Mail and connect one first.",
    );
  await db.transaction(async (tx) => {
    const [existing] = await tx
      .select({ accountId: _mailSortCheckDraws.accountId })
      .from(_mailSortCheckDraws)
      .where(eq(_mailSortCheckDraws.accountId, accountId))
      .for("update");
    if (existing && !replace)
      throw new SortCheckRefusal(
        "exists",
        "A sample is already drawn: drawing again drops its answers.",
      );
    await tx
      .delete(_mailSortReviews)
      .where(eq(_mailSortReviews.accountId, accountId));
    await tx
      .delete(_mailSortCheckPool)
      .where(eq(_mailSortCheckPool.accountId, accountId));
    await tx
      .delete(_mailSortCheckDraws)
      .where(eq(_mailSortCheckDraws.accountId, accountId));
    await tx
      .insert(_mailSortCheckDraws)
      .values({ accountId, startedAt: new Date() });
  });
  return accountId;
}

/**
 * One draw: its account and when it started. Every write of a draw's work
 * names it whole, so a run of a draw the user replaced — still in flight —
 * writes nothing into the new one.
 */
export type DrawKey = { accountId: string; startedAt: Date };

function drawIs(k: DrawKey) {
  return and(
    eq(_mailSortCheckDraws.accountId, k.accountId),
    eq(_mailSortCheckDraws.startedAt, k.startedAt),
  );
}

/**
 * The account's pool. Not keyed by draw: a replaced draw's run still in
 * flight can only list the same Inbox (a duplicate, ignored) or record a
 * thread's newest message (the same answer for any draw) — what must not
 * reach the new draw is its draw-row writes (`drawIs`).
 */
function poolOf(k: DrawKey) {
  return eq(_mailSortCheckPool.accountId, k.accountId);
}

/** The draw still to be worked on (pool not listed or not read), if any. */
export async function openDraw(): Promise<
  typeof _mailSortCheckDraws.$inferSelect | null
> {
  const [d] = await db
    .select()
    .from(_mailSortCheckDraws)
    .where(
      and(
        isNull(_mailSortCheckDraws.poolReadAt),
        isNull(_mailSortCheckDraws.error),
      ),
    )
    .limit(1);
  return d ?? null;
}

/** The pool's threads, listed: one row each. */
export async function listPool(
  k: DrawKey,
  threadIds: readonly string[],
): Promise<void> {
  // The pool first, then its size: a draw whose size is set has its pool.
  if (threadIds.length > 0)
    await db
      .insert(_mailSortCheckPool)
      .values(
        threadIds.map((threadId) => ({ accountId: k.accountId, threadId })),
      )
      .onConflictDoNothing();
  await db
    .update(_mailSortCheckDraws)
    .set({ pool: threadIds.length })
    .where(drawIs(k));
}

/** Up to `n` pool threads not read yet. */
export async function unreadPool(k: DrawKey, n: number): Promise<string[]> {
  const rows = await db
    .select({ threadId: _mailSortCheckPool.threadId })
    .from(_mailSortCheckPool)
    .where(and(poolOf(k), isNull(_mailSortCheckPool.readAt)))
    .orderBy(asc(_mailSortCheckPool.threadId))
    .limit(n);
  return rows.map((r) => r.threadId);
}

/**
 * A pool thread was read: its newest received sortable message is the one
 * the sample may take (none: the thread is skipped). `summary` null: gone.
 */
export async function recordRead(
  k: DrawKey,
  threadId: string,
  summary: ThreadSummary | null,
): Promise<void> {
  const newest =
    summary === null
      ? undefined
      : summary.messages
          .filter(isSortable)
          .sort((a, b) => b.date.getTime() - a.date.getTime())[0];
  await db
    .update(_mailSortCheckPool)
    .set(
      newest === undefined || summary === null
        ? { readAt: new Date(), skipped: true }
        : {
            readAt: new Date(),
            messageId: newest.id as string,
            from:
              newest.from === null
                ? ""
                : newest.from.name === null
                  ? newest.from.address
                  : `${newest.from.name} <${newest.from.address}>`,
            subject: summary.subject,
            receivedAt: newest.date,
          },
    )
    .where(and(poolOf(k), eq(_mailSortCheckPool.threadId, threadId)));
}

/**
 * Pool threads whose message is still `sorting` but was never handed to the
 * model (read while sorting was being switched off, or its queueing lost):
 * the draw queues them again before the pool counts as read, so the pick
 * never waits on a message nothing will sort.
 */
export async function unqueuedPool(k: DrawKey): Promise<string[]> {
  const p = _mailSortCheckPool;
  const s = _mailMessageSorts;
  const rows = await db
    .select({ threadId: p.threadId })
    .from(p)
    .leftJoin(
      s,
      and(eq(s.accountId, p.accountId), eq(s.messageId, p.messageId)),
    )
    .where(
      and(
        poolOf(k),
        isNotNull(p.readAt),
        isNotNull(p.messageId),
        // No sort row (read before its summary was) or one never queued.
        or(
          isNull(s.messageId),
          and(eq(s.state, "sorting"), isNull(s.queuedAt)),
        ),
      ),
    );
  return rows.map((r) => r.threadId);
}

/** Every pool thread is read: the sample is picked once none of their messages is still sorting. */
export async function markPoolRead(k: DrawKey): Promise<void> {
  await db
    .update(_mailSortCheckDraws)
    .set({ poolReadAt: new Date() })
    .where(drawIs(k));
}

/** The draw stopped: Mail could not read the Inbox (shown, and drawn again by the user). */
export async function failDraw(k: DrawKey, error: string): Promise<void> {
  await db.update(_mailSortCheckDraws).set({ error }).where(drawIs(k));
}

/** The pool's messages with their sorts (a message whose sort went — its thread gone — has none). */
async function poolSorts(k: DrawKey) {
  const p = _mailSortCheckPool;
  const s = _mailMessageSorts;
  return db
    .select({
      threadId: p.threadId,
      messageId: p.messageId,
      from: p.from,
      subject: p.subject,
      receivedAt: p.receivedAt,
      state: s.state,
      bundle: s.bundle,
      needs: s.needs,
      by: s.by,
      rule: s.rule,
      fact: s.fact,
    })
    .from(p)
    .leftJoin(
      s,
      and(eq(s.accountId, p.accountId), eq(s.messageId, p.messageId)),
    )
    .where(and(poolOf(k), isNotNull(p.messageId)));
}

/**
 * Picks the sample when its draw is ready for it — the pool read, and none
 * of its messages still sorting — and answers whether it did. Idempotent:
 * a picked draw is left alone.
 */
export async function pickIfSettled(zone: string): Promise<boolean> {
  const fmt = serverDateFormatter();
  const [d] = await db
    .select()
    .from(_mailSortCheckDraws)
    .where(
      and(
        isNotNull(_mailSortCheckDraws.poolReadAt),
        isNull(_mailSortCheckDraws.pickedAt),
      ),
    )
    .limit(1);
  if (!d) return false;
  const pool = await poolSorts(d);
  if (pool.some((r) => r.state === "sorting")) return false;
  const sorted = pool.filter(
    (r) =>
      r.state === "sorted" &&
      r.bundle !== null &&
      r.needs !== null &&
      r.by !== null,
  );
  const picks = pickSample(
    sorted.map((r) => ({
      messageId: r.messageId!,
      bundle: r.bundle!,
      needs: r.needs!,
      hasFact: r.fact !== null,
    })),
  );
  const byId = new Map(sorted.map((r) => [r.messageId!, r]));
  const now = new Date();
  await db.transaction(async (tx) => {
    // Picked by another run meanwhile: nothing to do.
    const [still] = await tx
      .select({ pickedAt: _mailSortCheckDraws.pickedAt })
      .from(_mailSortCheckDraws)
      .where(drawIs(d))
      .for("update");
    if (!still || still.pickedAt !== null) return;
    if (picks.length > 0)
      await tx.insert(_mailSortReviews).values(
        picks.map(({ messageId, stratum }) => {
          const r = byId.get(messageId)!;
          return {
            id: messageId,
            accountId: d.accountId,
            threadId: r.threadId,
            subject: r.subject ?? "",
            from: r.from ?? "",
            receivedAt: r.receivedAt ?? now,
            stratum,
            sortBundle: r.bundle as MailBundleId,
            sortNeeds: r.needs!,
            sortBy: r.by!,
            sortRule: r.rule,
            factText: r.fact === null ? null : factText(r.fact, fmt, zone),
            fact: r.fact,
            bundle: null,
            needs: null,
            factOk: null,
            reviewedAt: null,
            drawnAt: d.startedAt,
          };
        }),
      );
    await tx
      .update(_mailSortCheckDraws)
      .set({ pickedAt: now })
      .where(drawIs(d));
  });
  return true;
}

/**
 * Where the sample stands: the latest draw's (one account in practice — a
 * draw of another account is dropped by the next draw's `replace`).
 */
export async function checkStatus(): Promise<SortCheckStatus> {
  const [d] = await db
    .select()
    .from(_mailSortCheckDraws)
    .orderBy(desc(_mailSortCheckDraws.startedAt))
    .limit(1);
  if (!d) return { kind: "none" };
  const pool = await poolSorts(d);
  const failed = pool.filter((r) => r.state === "failed").length;
  if (d.pickedAt !== null)
    return {
      kind: "ready",
      startedAt: d.startedAt.toISOString(),
      pickedAt: d.pickedAt.toISOString(),
      failed,
      resort: d.resort,
    };
  const [read] = await db
    .select({ n: sql`count(*)::int`.mapWith(Number) })
    .from(_mailSortCheckPool)
    .where(and(poolOf(d), isNotNull(_mailSortCheckPool.readAt)));
  return {
    kind: "drawing",
    startedAt: d.startedAt.toISOString(),
    pool: d.pool,
    read: read?.n ?? 0,
    messages: pool.length,
    sorted: pool.filter((r) => r.state === "sorted").length,
    failed,
    error: d.error,
  };
}

/** The user's answer for one sampled message. */
export async function writeReview(answer: {
  id: string;
  bundle: MailBundleId;
  needs: boolean;
  factOk: boolean | null;
}): Promise<boolean> {
  const written = await db
    .update(_mailSortReviews)
    .set({
      bundle: answer.bundle,
      needs: answer.needs,
      factOk: answer.factOk,
      reviewedAt: new Date(),
    })
    .where(eq(_mailSortReviews.id, answer.id))
    .returning({ id: _mailSortReviews.id });
  return written.length > 0;
}

/** Every sampled message, for the re-sort. */
export async function sampleReviews(accountId: string) {
  return db
    .select()
    .from(_mailSortReviews)
    .where(eq(_mailSortReviews.accountId, accountId));
}

/** One sampled message sorted again (the re-sort). */
export type ResortedSample = {
  id: string;
  bundle: MailBundleId;
  needs: boolean;
  by: MailSortBy;
  rule: string | null;
  fact: MailFact | null;
  /** Its answer no longer matches: unchecked again. */
  reopen: boolean;
  /** When it was checked as the re-sort read it (null: unchecked): the write holds only while unchanged. */
  reviewedAt: Date | null;
};

/**
 * Starts a re-sort of the sample of the account Mail serves: its state is
 * `running` from here. Refused while one runs, or with no picked sample.
 */
export async function startResort(): Promise<DrawKey> {
  const accountId = await mailAccountId();
  if (accountId === null)
    throw new SortCheckRefusal("no-account", "Mail has no account yet.");
  const started = await db
    .update(_mailSortCheckDraws)
    .set({
      resort: { state: "running", startedAt: new Date().toISOString() },
    })
    .where(
      and(
        eq(_mailSortCheckDraws.accountId, accountId),
        isNotNull(_mailSortCheckDraws.pickedAt),
        or(
          isNull(_mailSortCheckDraws.resort),
          sql`${_mailSortCheckDraws.resort}->>'state' <> 'running'`,
        ),
      ),
    )
    .returning({
      accountId: _mailSortCheckDraws.accountId,
      startedAt: _mailSortCheckDraws.startedAt,
    });
  const [k] = started;
  if (k === undefined)
    throw new SortCheckRefusal(
      "exists",
      "No sample to re-sort, or a re-sort is already running.",
    );
  return k;
}

/** The draws whose re-sort is running: at boot, a run a restart killed goes on. */
export async function runningResorts(): Promise<DrawKey[]> {
  return db
    .select({
      accountId: _mailSortCheckDraws.accountId,
      startedAt: _mailSortCheckDraws.startedAt,
    })
    .from(_mailSortCheckDraws)
    .where(sql`${_mailSortCheckDraws.resort}->>'state' = 'running'`);
}

/**
 * Writes the re-sort into the sample: each message's sort replaced by its
 * new one (its fact's text in `zone`), and a reopened one's answer cleared,
 * so it is checked again from its new sort. One statement per message, each
 * whole: a re-sort that dies half way is run again (a message already
 * written is no longer moved). Only into draw `k`'s sample (a replaced
 * sample shares message ids), and only while the message's check is as the
 * re-sort read it: one the user checked meanwhile keeps the sort they saw.
 */
export async function writeResort(
  k: DrawKey,
  rows: readonly ResortedSample[],
  zone: string,
): Promise<void> {
  const fmt = serverDateFormatter();
  for (const r of rows)
    await db
      .update(_mailSortReviews)
      .set({
        sortBundle: r.bundle,
        sortNeeds: r.needs,
        sortBy: r.by,
        sortRule: r.rule,
        fact: r.fact,
        factText: r.fact === null ? null : factText(r.fact, fmt, zone),
        ...(r.reopen
          ? { bundle: null, needs: null, factOk: null, reviewedAt: null }
          : {}),
      })
      .where(
        and(
          eq(_mailSortReviews.id, r.id),
          eq(_mailSortReviews.accountId, k.accountId),
          eq(_mailSortReviews.drawnAt, k.startedAt),
          r.reviewedAt === null
            ? isNull(_mailSortReviews.reviewedAt)
            : eq(_mailSortReviews.reviewedAt, r.reviewedAt),
        ),
      );
}

/** Records how draw `k`'s re-sort ended (a replaced draw's is dropped). */
export async function endResort(
  k: DrawKey,
  resort: ResortState,
): Promise<void> {
  await db.update(_mailSortCheckDraws).set({ resort }).where(drawIs(k));
}

/** The checked messages, for the replay. */
export async function checkedReviews(accountId: string) {
  return db
    .select()
    .from(_mailSortReviews)
    .where(
      and(
        eq(_mailSortReviews.accountId, accountId),
        isNotNull(_mailSortReviews.reviewedAt),
      ),
    );
}
