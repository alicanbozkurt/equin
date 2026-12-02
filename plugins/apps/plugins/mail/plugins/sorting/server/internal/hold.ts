import { z } from "zod";
import { and, eq, lte } from "drizzle-orm";
import { db } from "@plugins/database/server";
import { runInRootContext } from "@plugins/infra/plugins/runtime-profiler/core";
import { defineJob, type EnqueueTx } from "@plugins/infra/plugins/jobs/server";
import { mailCache } from "@plugins/apps/plugins/mail/plugins/cache/server";
import { _mailMessageSorts } from "./tables";

// The 45 s hold (Mail v2 design §2, the user's V7): new mail stage 1 could
// not decide is `held` — its thread hidden from every window — while stage 2
// sorts it in the sync tier. Its deadline is a durable delayed job, never a
// timer in memory, so a restart keeps it: at `held_until` a message still
// held turns `sorting` and shows with the "sorting…" mark.

/**
 * Turns every message whose hold ran out from `held` to `sorting`, and
 * re-reads their threads' rows (they appear). A message sorted before its
 * deadline is not held any more: nothing to do.
 */
export async function releaseExpiredHolds(now: Date): Promise<string[]> {
  const rows = await db
    .update(_mailMessageSorts)
    .set({ state: "sorting" })
    .where(
      and(
        eq(_mailMessageSorts.state, "held"),
        lte(_mailMessageSorts.heldUntil, now),
      ),
    )
    .returning({ threadId: _mailMessageSorts.threadId });
  return [...new Set(rows.map((r) => r.threadId))];
}

export const mailSortingHoldExpiredJob = defineJob({
  name: "mail-sorting.hold-expired",
  description:
    "Shows new mail that could not be sorted within its 45-second hold, marked as still sorting, so nothing stays hidden longer than that.",
  // One UPDATE and a notify.
  hold: "instant",
  input: z.object({}),
  event: z.never(),
  // One deadline run per batch of held mail, each at its own deadline; a
  // run finding nothing expired does nothing.
  dedup: "none",
  run: async () => {
    const threads = await releaseExpiredHolds(new Date());
    if (threads.length === 0) return;
    mailCache.derivedChanged(threads);
    // Still unsorted: the drain takes them now (old mail's lane).
    notifySortsQueued("old");
  },
});

/** Schedules the deadline run for messages held until `until`, in the caller's transaction. */
export async function scheduleHoldDeadline(
  until: Date,
  tx: EnqueueTx,
): Promise<void> {
  await mailSortingHoldExpiredJob.enqueue({}, { runAt: until, tx });
}

/**
 * Who hears that messages wait for the model in a lane (`new`: held by
 * stage 1; `old`: a hold ran out): the desktop half's model jobs, which
 * this portable half cannot name. One listener per process in practice;
 * none on a host without Claude Code (a hold then simply runs out).
 */
const queuedListeners = new Set<(lane: "new" | "old") => void>();

export function onSortsQueued(
  listener: (lane: "new" | "old") => void,
): () => void {
  queuedListeners.add(listener);
  return () => queuedListeners.delete(listener);
}

export function notifySortsQueued(lane: "new" | "old"): void {
  // In the ROOT context: stage 1 queues from inside whatever read summarized
  // the message — often a loader's (`mail.thread` refetching a summary) — and
  // the model job a listener enqueues there would be counted in that
  // loader's read set (report-1796214796-93tich).
  runInRootContext(() => {
    for (const l of queuedListeners) l(lane);
  });
}
