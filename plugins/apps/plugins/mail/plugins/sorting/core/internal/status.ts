import { z } from "zod";
import { liveValue } from "@plugins/network/plugins/live/core";

// What the health report's "Mail sorting" row reads (design §2, "Claude
// unavailable"): how many messages wait for the model, since when, how many
// it could not sort, and whether Claude Code can run at all.

/** A message waiting this long for the model draws attention. */
export const SORT_WAIT_ATTENTION_MS = 5 * 60_000;

export const MailSortingStatusSchema = z.discriminatedUnion("kind", [
  /** Sorting is switched off: no row. */
  z.object({ kind: z.literal("off") }),
  z.object({
    kind: z.literal("on"),
    /** Messages read in full and queued for the model, not answered yet. */
    waiting: z.number().int(),
    /** When the longest-waiting one was queued (null: none waits). */
    oldestQueuedAt: z.iso.datetime().nullable(),
    /** Messages the model could not sort (their threads read "Could not sort"; asked again on stage 2's schedule). */
    failed: z.number().int(),
    /** The latest failure's reason (null: none). */
    lastError: z.string().nullable(),
    /** Sorted by the model in the last 24 hours. */
    sortedToday: z.number().int(),
    /** Why Claude Code cannot run now (null: it can). */
    claudeBlocked: z.string().nullable(),
    /**
     * What the drain's run is waiting on right now to read the mail it
     * sorts, in a reader's words ("Waiting on Gmail's per-minute quota");
     * null while it is not held by the provider's limit.
     */
    readWait: z.string().nullable(),
  }),
]);
export type MailSortingStatus = z.infer<typeof MailSortingStatusSchema>;

/** `mail-sorting.status`: pushed on every stage-2 write and every Claude Code status move. */
export const mailSortingStatus = liveValue("mail-sorting.status", {
  schema: MailSortingStatusSchema,
  // Served by the desktop half: it asks whether Claude Code can run.
  needsMachine: { feature: "Mail sorting" },
});
