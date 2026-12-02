import { and, eq, inArray, isNull, ne, or, sql } from "drizzle-orm";
import { db } from "@plugins/database/server";
import type { ThreadSummary } from "@plugins/apps/plugins/mail/plugins/provider/core";
import {
  _mailThreads,
  loadSummary,
  mailCache,
} from "@plugins/apps/plugins/mail/plugins/cache/server";
import { sortFingerprint, sortingEnabled } from "./deriver";
import { notifySortsQueued } from "./hold";
import { queueForModel } from "./stage2";
import { _mailMessageSorts } from "./tables";

/** What `resortStale` reads and calls: the switch, today's fingerprint, the requeue (tests pass their own). */
export type ResortDeps = {
  enabled: () => boolean;
  under: () => string;
  requeue: (accountId: string, summary: ThreadSummary) => Promise<number>;
  /** These threads' rows moved. */
  changed: (threadIds: readonly string[]) => void;
  /** Some messages wait for the model now. */
  queued: () => void;
};

/** Stale sorts re-done per pass (one delete, one summary read). */
const RESORT_CHUNK = 200;

/**
 * Re-does every sort made under another `sortFingerprint` than today's —
 * the bundles it chose from, the prompt or the built-in rules changed since
 * (the user's hand check split Reading into Promotional, added Other and
 * Direct, and made needs-you stricter: a sort from before would fold the
 * Inbox by the old categories). Only the user's own choices are kept (a
 * user rule's sort, a move).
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
 * Run when sorting is on: at boot and when the switch turns on.
 */
export async function resortStale(
  deps: ResortDeps = {
    enabled: sortingEnabled,
    under: sortFingerprint,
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
      for (const { summary } of cached) {
        // Stage 1 again (a message with no sort), then the model for the rest.
        if ((await deps.requeue(accountId, loadSummary(summary))) > 0) {
          queued = true;
        }
      }
      for (const id of threadIds) threads.add(id);
    }
    resorted += batch.length;
    deps.changed([...threads]);
  }
  if (queued) deps.queued();
  return resorted;
}
