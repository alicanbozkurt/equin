import { z } from "zod";
import {
  liveValue,
  type LiveWhereOf,
} from "@plugins/network/plugins/live/core";
import {
  mailInboxView,
  mailThreads,
} from "@plugins/apps/plugins/mail/plugins/cache/core";

/**
 * What Pending lists: the Inbox's threads still sorting or that could not
 * be sorted — a residual over the Inbox, bounded by sorting's candidates
 * (the threads with a message in that state). The threads list's Pending
 * count reads it; `mail-sorting.pending-count` counts it.
 */
export const MAIL_PENDING_WHERE: LiveWhereOf<typeof mailThreads> = {
  and: [
    mailInboxView.where,
    { column: "sortState", op: "in", operand: ["sorting", "failed"] },
  ],
};

export const MailPendingCountSchema = z.discriminatedUnion("kind", [
  /** How many Inbox threads are not sorted yet, exactly. */
  z.object({ kind: z.literal("count"), n: z.number().int().nonnegative() }),
  /** The Mail cache holds no account yet. */
  z.object({ kind: z.literal("none") }),
]);
export type MailPendingCount = z.infer<typeof MailPendingCountSchema>;

/**
 * `mail-sorting.pending-count`: how many threads Pending lists
 * ({@link MAIL_PENDING_WHERE}), counted exactly by the Mail cache from
 * Postgres alone; re-read on every thread change the cache announces.
 */
export const mailPendingCount = liveValue("mail-sorting.pending-count", {
  schema: MailPendingCountSchema,
});
