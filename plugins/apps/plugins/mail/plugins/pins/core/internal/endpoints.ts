import { z } from "zod";
import { defineEndpoint } from "@plugins/infra/plugins/endpoints/core";

/** A thread's marks: `locked` (Done off) and `pinned` (its own row). */
export const MAIL_MARKS = ["locked", "pinned"] as const;
export type MailMark = (typeof MAIL_MARKS)[number];

/**
 * Sets one mark of one thread of the account Mail reads: `locked` (Done is
 * off for it: neither its Done nor a Done all takes it) or `pinned` (it keeps
 * its own row in the Inbox, out of its bundle). Answered once the mark is
 * stored and the thread's rows notified (its column moved).
 */
export const setMailPin = defineEndpoint({
  route: "POST /api/mail/pins",
  body: z.object({
    threadId: z.string().min(1),
    mark: z.enum(MAIL_MARKS),
    on: z.boolean(),
  }),
});
