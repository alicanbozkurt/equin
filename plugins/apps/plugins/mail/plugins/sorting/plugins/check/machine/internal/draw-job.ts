import { z } from "zod";
import { defineJob } from "@plugins/infra/plugins/jobs/server";
import { createCoalescer } from "@plugins/packages/plugins/coalesce/core";
import {
  mailCache,
  MailThreadUnavailableError,
  onMailThreadsChanged,
} from "@plugins/apps/plugins/mail/plugins/cache/server";
import { mailInboxView } from "@plugins/apps/plugins/mail/plugins/cache/core";
import {
  queueForModel,
  sortingEnabled,
} from "@plugins/apps/plugins/mail/plugins/sorting/server";
import {
  kickModel,
  userZone,
} from "@plugins/apps/plugins/mail/plugins/sorting/machine";
import {
  failDraw,
  listPool,
  type DrawKey,
  markPoolRead,
  openDraw,
  pickIfSettled,
  recordRead,
  unqueuedPool,
  unreadPool,
} from "../../server";
import { SAMPLE_POOL_THREADS } from "../../core";

// Drawing a sample (design §5): the Inbox's newest threads are the pool;
// each is read in full ONCE (the reader's own body store, so the check
// opens every message at once and the replay reads it again for free) and
// its messages handed to the sorter — stage 1, then the model through the
// sorting drain. Once none of the pool is still sorting, the sample is
// picked (`pickIfSettled`), heard through the threads the drain notifies.

/** Threads read per run: full reads at Mail's speculative pace, a few a minute. */
const READS_PER_RUN = 10;

export const sortCheckDrawJob = defineJob({
  name: "mail-sorting-check.draw",
  description:
    "Reads the Inbox's newest threads for the Mail sorting check's sample and hands their messages to the sorter.",
  hold: "minutes",
  inProcess:
    "each run reads at most 10 threads into Mail's body store and records each as it goes; a run killed by a restart is re-run from the threads not recorded yet",
  input: z.object({}),
  event: z.never(),
  dedup: { key: () => "draw" },
  serial: true,
  maxAttempts: 3,
  run: async () => {
    // Off: nothing would sort the pool. The switch turning on kicks the draw again.
    if (!sortingEnabled()) return;
    const d = await openDraw();
    if (d === null) return;
    try {
      await drawStep(d);
    } catch (err) {
      // Shown on the check, which offers drawing again: a draw is never left
      // "drawing" by a run that died.
      await failDraw(d, err instanceof Error ? err.message : String(err));
      throw err;
    }
  },
});

/** One run of a draw: list the pool (first run), then read up to READS_PER_RUN of it. */
async function drawStep(d: DrawKey & { pool: number | null }): Promise<void> {
  if (d.pool === null) {
    let rows;
    try {
      rows = await mailCache.window({
        where: mailInboxView.where,
        limit: SAMPLE_POOL_THREADS,
      });
    } catch (err) {
      if (!(err instanceof MailThreadUnavailableError)) throw err;
      await failDraw(d, err.message);
      return;
    }
    await listPool(
      d,
      rows.map((r) => r.id),
    );
  }
  const unread = await unreadPool(d, READS_PER_RUN);
  // Once every thread is read, the ones whose message was never queued are
  // read again (from the body store: free) and queued, before the pool
  // counts as read.
  const ids = unread.length > 0 ? unread : await unqueuedPool(d);
  let queued = 0;
  for (const id of ids) {
    // Switched off meanwhile: the thread is left unread (queueing would
    // refuse it), and the switch turning on again goes on from here.
    if (!sortingEnabled()) return;
    let read;
    try {
      read = await mailCache.threadContent(id);
    } catch (err) {
      if (!(err instanceof MailThreadUnavailableError)) throw err;
      if (err.reason === "gone") {
        await recordRead(d, id, null);
        continue;
      }
      await failDraw(d, err.message);
      return;
    }
    if (read.accountId !== d.accountId) {
      await failDraw(
        d,
        "Mail now serves another account than the one this sample was drawn on: draw again.",
      );
      return;
    }
    queued += await queueForModel(d.accountId, [read.summary]);
    await recordRead(d, id, read.summary);
  }
  if (queued > 0) await kickModel();
  if (unread.length > 0) {
    // More to read, or the unqueued ones to look at once the reads are done.
    await sortCheckDrawJob.enqueue({});
    return;
  }
  if ((await unqueuedPool(d)).length > 0) {
    // Read again and still not queued: the sorter refused them (sorting off
    // meanwhile — its switch kicks the draw again).
    return;
  }
  await markPoolRead(d);
  await pickIfSettled(userZone());
}

/** Start (or continue) the draw. */
export async function kickDraw(): Promise<void> {
  await sortCheckDrawJob.enqueue({});
}

/**
 * The pick waits for the pool's last message to be sorted: every stage-2
 * answer notifies its threads, so each notification looks once whether the
 * sample can be picked now (coalesced: a burst looks once). At boot it
 * looks too.
 */
export function watchForPick(): () => void {
  const picker = createCoalescer({
    name: "mail-sorting-check-pick",
    // Its own root entry: a thread change announced from any caller asks for
    // the pick, which belongs to none of them.
    rootEntry: "mail-sorting-check:pick",
    run: async () => {
      await pickIfSettled(userZone());
    },
  });
  picker.trigger();
  return onMailThreadsChanged(() => picker.trigger());
}
