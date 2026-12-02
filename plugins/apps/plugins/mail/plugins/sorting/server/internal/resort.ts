import { and, eq, inArray, isNull, ne, or, sql } from "drizzle-orm";
import { db } from "@plugins/database/server";
import { defineWarmup } from "@plugins/infra/plugins/warmup/server";
import type { ThreadSummary } from "@plugins/apps/plugins/mail/plugins/provider/core";
import {
  _mailThreads,
  loadSummary,
  mailCache,
} from "@plugins/apps/plugins/mail/plugins/cache/server";
import { MAIL_BUNDLE_SET } from "../../core";
import { sortingEnabled } from "./deriver";
import { notifySortsQueued } from "./hold";
import { queueForModel } from "./stage2";
import { _mailMessageSorts } from "./tables";

/** What `resortStale` reads and calls: the switch, today's fingerprint, the requeue (tests pass their own). */
export type ResortDeps = {
  enabled: () => boolean;
  under: () => string;
  /** Stage 1 and the model's queue for these cached threads, in one pass; answers how many were queued. */
  requeue: (
    accountId: string,
    summaries: readonly ThreadSummary[],
  ) => Promise<number>;
  /** These threads' rows moved. */
  changed: (threadIds: readonly string[]) => void;
  /** Some messages wait for the model now. */
  queued: () => void;
};

/** Stale sorts re-done per pass (one delete, one summary read, one stage 1 and requeue). */
const RESORT_CHUNK = 200;

/**
 * Re-does every sort made under another bundle set than today's
 * (`MAIL_BUNDLE_SET`: the user's hand check split Reading into Promotional
 * and added Other and Direct — a sort from before would fold the Inbox by
 * categories that are gone). A change to the prompt or the built-in rules
 * never gets here: it applies to the mail sorted from then on. Only the
 * user's own choices are kept (a user rule's sort, a move).
 *
 * Only mail the cache holds is sorted again — never a backfill: each stale
 * sort is dropped, and its cached thread goes through stage 1 and, for what
 * stage 1 leaves, the model's drain (`queueForModel`: its body is the
 * stored one, else read at speculative priority). A stale sort whose thread
 * is no longer cached is just dropped: when a listing brings the thread
 * back, it is sorted as any mail read for the first time. While a thread
 * waits for the model it reads `sorting` and keeps its own Inbox row (the
 * fold keeps what is sorting), so nothing is hidden on an old answer.
 *
 * Run when sorting is on: once per boot as a warm-up (`resortStaleWarmup`),
 * and when the switch turns on (`watchSortingSettings`).
 */
export async function resortStale(
  deps: ResortDeps = {
    enabled: sortingEnabled,
    under: () => MAIL_BUNDLE_SET,
    requeue: queueForModel,
    changed: (ids) => mailCache.derivedChanged(ids),
    queued: () => notifySortsQueued("old"),
  },
): Promise<number> {
  if (!deps.enabled()) return 0;
  const under = deps.under();
  const s = _mailMessageSorts;
  const stale = and(
    eq(s.state, "sorted"),
    inArray(s.by, ["rule", "memo", "model"]),
    // A user rule's sort is the user's choice, whatever the rules say.
    or(isNull(s.rule), ne(s.rule, "user")),
    sql`${s.sortedUnder} is distinct from ${under}`,
  );
  let resorted = 0;
  let queued = false;
  for (;;) {
    const batch = await db
      .select({
        accountId: s.accountId,
        messageId: s.messageId,
        threadId: s.threadId,
      })
      .from(s)
      .where(stale)
      .limit(RESORT_CHUNK);
    if (batch.length === 0) break;
    const byAccount = new Map<string, typeof batch>();
    for (const r of batch) {
      const list = byAccount.get(r.accountId) ?? [];
      list.push(r);
      byAccount.set(r.accountId, list);
    }
    const threads = new Set<string>();
    for (const [accountId, rows] of byAccount) {
      await db.delete(s).where(
        and(
          eq(s.accountId, accountId),
          inArray(
            s.messageId,
            rows.map((r) => r.messageId),
          ),
          stale,
        ),
      );
      const threadIds = [...new Set(rows.map((r) => r.threadId))];
      const cached = await db
        .select({ summary: _mailThreads.summary })
        .from(_mailThreads)
        .where(
          and(
            eq(_mailThreads.accountId, accountId),
            inArray(_mailThreads.threadId, threadIds),
          ),
        );
      // Stage 1 again (a message with no sort), then the model for the
      // rest — the chunk's threads at once, never a thread at a time.
      const summaries = cached.map((c) => loadSummary(c.summary));
      if ((await deps.requeue(accountId, summaries)) > 0) queued = true;
      for (const id of threadIds) threads.add(id);
    }
    resorted += batch.length;
    deps.changed([...threads]);
  }
  if (queued) deps.queued();
  return resorted;
}

/**
 * The boot pass: stale sorts exist only after a change to the prompt, the
 * bundle set or the built-in rules — that is, after a restart — so each boot
 * looks once (a select that finds nothing when nothing changed). A warm-up,
 * not `onReady` work: it runs after the tabs' restart replay has settled
 * instead of competing with it, and when there is work (≈240 sorts on main
 * after the bundles changed, 10 s) it is re-sorting and Haiku calls nobody
 * waits on. Until it runs, a stale sort folds by its old bundle for those
 * few seconds, as it did while the onReady pass was running.
 */
export const resortStaleWarmup = defineWarmup({
  name: "mail-sorting.resort-stale",
  description:
    "Re-sorts the cached mail that was sorted under older bundles, prompt or rules, so the Inbox never folds by a bundle set that is gone.",
  scope: "worktree",
  run: async () => {
    await resortStale();
  },
});
