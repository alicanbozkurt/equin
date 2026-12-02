import { and, eq, inArray } from "drizzle-orm";
import type { Filter } from "@plugins/network/plugins/live/plugins/filter/core";
import { db } from "@plugins/database/server";
import { candidateClause } from "./candidate-clause";
import { hashHex } from "@plugins/packages/plugins/string-hash/core";
import { getConfig } from "@plugins/config_v2/server";
import {
  _mailMailboxes,
  defineMailRowDeriver,
} from "@plugins/apps/plugins/mail/plugins/cache/server";
import type { MailDerivedRow } from "@plugins/apps/plugins/mail/plugins/cache/core";
import type {
  Mailbox,
  MailboxId,
  MessageFacts,
  ThreadSummary,
} from "@plugins/apps/plugins/mail/plugins/provider/core";
import {
  heldOnArrival,
  isSortable,
  MAIL_HOLD_MS,
  mailBundlesConfig,
  mailSortingConfig,
  senderKeyOf,
  stage1,
  threadDerived,
  threadLabelBundle,
  type MailMessageSort,
  type MailSenderMemo,
  type MailSenderRule,
} from "../../core";
import { MailSorting } from "./rules-slot";
import { memoFingerprint } from "./model-input";
import {
  _mailGivenSorts,
  _mailMessageSorts,
  _mailSenderMemo,
  _mailSenderRules,
} from "./tables";
import { notifySortsQueued, scheduleHoldDeadline } from "./hold";
import { givenSortsOf } from "./given";
import { scheduleNeedsUntil } from "./move";
import { userZone } from "./zone";

/**
 * What a sort is made under (`mail_message_sorts.sorted_under`): the
 * memo's fingerprint (the system prompt and the answer schema, so the
 * bundle set) and the built-in rules. A sort made under another one is
 * re-done for the mail the cache holds (`resortStale`). Not the model id:
 * a new Haiku does not make every sort stale.
 */
export function sortFingerprint(): string {
  const rules = MailSorting.Rule.getContributions();
  if (sortPrint === null || sortPrint.rules !== rules) {
    sortPrint = {
      rules,
      print: hashHex(JSON.stringify([memoFingerprint(), rules])),
    };
  }
  return sortPrint.print;
}
let sortPrint: { rules: unknown; print: string } | null = null;

/** Sorting is on (Settings → Config → mail-sorting), read per use. */
export function sortingEnabled(): boolean {
  return getConfig(mailSortingConfig).enabled;
}

/**
 * Stage 1 (design §1): every received message the cache sees for the first
 * time — in the summaries it just read from the provider — is sorted from
 * a sort given with it (`mail_given_sorts`: a host with no model, the
 * website's demo), else the user's rule for its sender, the built-in rules
 * and the sender memo, with no I/O beyond four batched reads and one insert.
 * A message already sorted keeps its sort (a sort is made once).
 */
export async function sortNew(
  accountId: string,
  summaries: readonly ThreadSummary[],
  ctx: { arrived: ReadonlySet<string> },
): Promise<void> {
  if (!sortingEnabled()) return;
  const candidates = summaries.flatMap((s) =>
    s.messages.filter(isSortable).map((m) => ({ thread: s.id as string, m })),
  );
  if (candidates.length === 0) return;
  const known = new Set(
    (
      await db
        .select({ messageId: _mailMessageSorts.messageId })
        .from(_mailMessageSorts)
        .where(
          and(
            eq(_mailMessageSorts.accountId, accountId),
            inArray(
              _mailMessageSorts.messageId,
              candidates.map((c) => c.m.id as string),
            ),
          ),
        )
    ).map((r) => r.messageId),
  );
  const fresh = candidates.filter((c) => !known.has(c.m.id as string));
  if (fresh.length === 0) return;
  const keys = [
    ...new Set(
      fresh.map((c) => senderKeyOf(c.m)).filter((k): k is string => k !== null),
    ),
  ];
  const userRules = new Map<string, MailSenderRule>();
  const memos = new Map<string, MailSenderMemo>();
  if (keys.length > 0) {
    for (const r of await db
      .select()
      .from(_mailSenderRules)
      .where(
        and(
          eq(_mailSenderRules.accountId, accountId),
          inArray(_mailSenderRules.senderKey, keys),
        ),
      ))
      userRules.set(r.senderKey, { bundle: r.bundle, needs: r.needs });
    for (const r of await db
      .select()
      .from(_mailSenderMemo)
      .where(
        and(
          eq(_mailSenderMemo.accountId, accountId),
          inArray(_mailSenderMemo.senderKey, keys),
          // A memo learnt under another prompt (another bundle set) is not read.
          eq(_mailSenderMemo.taughtUnder, memoFingerprint()),
        ),
      ))
      memos.set(r.senderKey, r);
  }
  const given = await givenSortsOf(
    accountId,
    fresh.map((c) => ({ id: c.m.id as string, date: c.m.date })),
    userZone(),
  );
  const rules = MailSorting.Rule.getContributions();
  const under = sortFingerprint();
  const now = new Date();
  const heldUntil = new Date(now.getTime() + MAIL_HOLD_MS);
  let held = false;
  // Two summaries of one batch may name the same message (a thread listed
  // twice): one sort each.
  const rows = new Map<string, typeof _mailMessageSorts.$inferInsert>();
  // A code given as needing the user is re-filed when it expires.
  const needsUntil: { at: Date; threadId: string }[] = [];
  for (const { thread, m } of fresh) {
    const key = senderKeyOf(m);
    const g = given.get(m.id as string);
    if (g !== undefined) {
      rows.set(m.id as string, {
        accountId,
        messageId: m.id as string,
        threadId: thread,
        state: "sorted",
        bundle: g.bundle,
        needs: g.needs,
        by: "given",
        kind: g.fact?.kind ?? null,
        fact: g.fact,
        links: g.links,
        needsUntil: g.needsUntil,
        senderKey: key,
        sortedAt: now,
        sortedUnder: under,
      });
      if (g.needsUntil !== null && g.needsUntil > now)
        needsUntil.push({ at: g.needsUntil, threadId: thread });
      continue;
    }
    const sort = stage1(m, {
      userRule: key === null ? null : (userRules.get(key) ?? null),
      memo: key === null ? null : (memos.get(key) ?? null),
      rules,
    });
    // New mail stage 1 left undecided is held (hidden) while stage 2 sorts
    // it in the sync tier; it is queued for the model at once (its body is
    // read by the model lane itself, design §2).
    const hold = heldOnArrival(sort, m, ctx.arrived.has(sort.messageId), now);
    if (hold) held = true;
    rows.set(sort.messageId, {
      accountId,
      messageId: sort.messageId,
      threadId: thread,
      state: hold ? "held" : sort.state,
      ...(hold ? { heldUntil, queuedAt: now } : {}),
      bundle: sort.bundle,
      needs: sort.needs,
      by: sort.by,
      rule: sort.rule,
      senderKey: key,
      sortedAt: sort.state === "sorted" ? now : null,
      sortedUnder: sort.state === "sorted" ? under : null,
    });
  }
  // The held rows and their deadline run commit together: a hold with no
  // deadline would hide its thread for good once Claude Code cannot sort it.
  const anyHeld = await db.transaction(async (tx) => {
    const inserted = await tx
      .insert(_mailMessageSorts)
      .values([...rows.values()])
      .onConflictDoNothing()
      .returning({ state: _mailMessageSorts.state });
    const some = held && inserted.some((r) => r.state === "held");
    if (some) await scheduleHoldDeadline(heldUntil, tx);
    for (const { at, threadId } of needsUntil)
      await scheduleNeedsUntil(at, [threadId], tx);
    return some;
  });
  if (anyHeld) notifySortsQueued("new");
}

/** The account's mailboxes as the label tree needs them. */
async function labelTree(accountId: string): Promise<Map<string, Mailbox>> {
  const rows = await db
    .select({
      id: _mailMailboxes.mailboxId,
      name: _mailMailboxes.name,
      kind: _mailMailboxes.kind,
      parentId: _mailMailboxes.parentId,
    })
    .from(_mailMailboxes)
    .where(eq(_mailMailboxes.accountId, accountId));
  return new Map(
    rows.map((r) => [
      r.id,
      {
        id: r.id as MailboxId,
        name: r.name,
        kind: r.kind as Mailbox["kind"],
        parentId: r.parentId as MailboxId | null,
        role: null,
        counts: null,
        color: null,
      },
    ]),
  );
}

/** The derived columns of these threads (design §1.5): nothing while sorting is off. */
async function rowsOf(
  accountId: string,
  summaries: readonly ThreadSummary[],
): Promise<ReadonlyMap<string, Partial<MailDerivedRow>>> {
  const out = new Map<string, Partial<MailDerivedRow>>();
  if (!sortingEnabled() || summaries.length === 0) return out;
  const ids = summaries.flatMap((s) => s.messages.map((m) => m.id as string));
  const sorts = new Map<string, MailMessageSort>();
  for (const r of await db
    .select()
    .from(_mailMessageSorts)
    .where(
      and(
        eq(_mailMessageSorts.accountId, accountId),
        inArray(_mailMessageSorts.messageId, ids),
      ),
    ))
    sorts.set(r.messageId, r);
  const settings = getConfig(mailBundlesConfig);
  const tree = await labelTree(accountId);
  const now = new Date();
  for (const s of summaries) {
    out.set(
      s.id,
      threadDerived(
        s,
        sorts,
        (labels) => threadLabelBundle(labels, tree, settings),
        now,
      ),
    );
  }
  return out;
}

/**
 * The threads that can pass a residual (`MailRowDeriver.candidates`): a
 * thread is in a built-in bundle, or needs you, only through a SORTED
 * message saying so — so a root conjunct `bundle = X` / `bundle in [X…]`
 * (built-in bundles) or `needsYou = true` names its candidates in
 * `mail_message_sorts`. A bundled label's value (read from the thread's
 * labels, not stored) and every other residual: `null`, any thread may.
 */
async function candidatesOf(
  accountId: string,
  residual: Filter,
): Promise<readonly string[] | null> {
  const named = candidateClause(residual);
  if (named === null) return null;
  // Sorting off: no row has a needs-you or a bundle to pass.
  if (!sortingEnabled()) return [];
  const s = _mailMessageSorts;
  return threadIdsWhere(
    accountId,
    named.kind === "needs"
      ? eq(s.needs, true)
      : inArray(s.bundle, named.values),
  );
}

async function threadIdsWhere(
  accountId: string,
  cond: ReturnType<typeof eq>,
): Promise<string[]> {
  const s = _mailMessageSorts;
  const rows = await db
    .selectDistinct({ threadId: s.threadId })
    .from(s)
    .where(and(eq(s.accountId, accountId), eq(s.state, "sorted"), cond));
  return rows.map((r) => r.threadId);
}

/** Sorting's row deriver: stage 1 on every summary the cache writes, the Bundle / Needs you / Sorting columns on every row. */
export const sortingDeriver = defineMailRowDeriver({
  id: "sorting",
  label: "Sorting",
  reads: {
    tables: [
      _mailMessageSorts,
      _mailSenderMemo,
      _mailSenderRules,
      _mailGivenSorts,
    ],
    reason:
      "a sort, memo or rule moves only through stage 1 (inside the summary write the cache notifies), stage 2's answers and corrections, which notify the threads they moved (mailCache.derivedChanged)",
  },
  summarized: sortNew,
  rows: rowsOf,
  candidates: candidatesOf,
});

/**
 * Stage 1 as it would decide `m` NOW, for the sorting check's replay
 * (design §5): the user's rule for its sender, else the built-in rules —
 * no sender memo (what the memo holds was learnt from the very sorts being
 * replayed). Writes nothing.
 */
export async function replayStage1(
  accountId: string,
  m: MessageFacts,
): Promise<MailMessageSort> {
  const key = senderKeyOf(m);
  let userRule: MailSenderRule | null = null;
  if (key !== null) {
    const [r] = await db
      .select()
      .from(_mailSenderRules)
      .where(
        and(
          eq(_mailSenderRules.accountId, accountId),
          eq(_mailSenderRules.senderKey, key),
        ),
      );
    if (r) userRule = { bundle: r.bundle, needs: r.needs };
  }
  return stage1(m, {
    userRule,
    memo: null,
    rules: MailSorting.Rule.getContributions(),
  });
}
