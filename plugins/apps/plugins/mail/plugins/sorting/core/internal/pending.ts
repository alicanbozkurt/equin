import { z } from "zod";
import {
  liveValue,
  type LiveWhereOf,
} from "@plugins/network/plugins/live/core";
import { mailThreads } from "@plugins/apps/plugins/mail/plugins/cache/core";
import { roleMailboxId } from "@plugins/apps/plugins/mail/plugins/provider/core";

/**
 * What Pending lists: every thread still in the sort queue — a received
 * message still sorting, or that could not be sorted — wherever it is (the
 * Inbox, Done, a label), never in Spam or Trash (sorting never takes their
 * mail). The user's call (2026-12-03): Pending is the queue, not the
 * Inbox's part of it. Answered by the Mail cache from sorting's candidates
 * (the threads with a message in that state), so the list and
 * `mail-sorting.pending-count` are one read.
 */
export const MAIL_PENDING_WHERE: LiveWhereOf<typeof mailThreads> = {
  and: [
    {
      column: "mailboxes",
      op: "hasNone",
      operand: [roleMailboxId("spam"), roleMailboxId("trash")],
    },
    { column: "sortState", op: "in", operand: ["sorting", "failed"] },
  ],
};

export const MailPendingCountSchema = z.discriminatedUnion("kind", [
  /** How many threads are still in the sort queue (not Spam or Trash), exactly. */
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
