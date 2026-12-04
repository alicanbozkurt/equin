import { z } from "zod";
import { liveValue } from "@plugins/network/plugins/live/core";

/**
 * How far the cache has checked one view's question (`mailCache.coverage`):
 * - `none` — the cache holds no account, or cannot place the question;
 * - `covered` — `checkedBack`: the date the provider's listing reached (ISO;
 *   null before any listing), `exhausted`: it reached the mailbox's end,
 *   `threads`: the threads the question holds so far, `bundled`: how many of
 *   them a folded view (the Inbox's bundles) draws inside a bundle row
 *   instead of on their own.
 */
export const MailCoverageSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("none") }),
  z.object({
    kind: z.literal("covered"),
    checkedBack: z.string().nullable(),
    exhausted: z.boolean(),
    threads: z.number().int().nonnegative(),
    bundled: z.number().int().nonnegative(),
  }),
]);
export type MailCoverage = z.infer<typeof MailCoverageSchema>;

/**
 * `mail.coverage` (`{ where }`: the view's `mail.threads` filter as JSON — exactly the `where` the list's live read asks): how far back
 * the cache has checked it. What the thread list's end line says while the
 * list grows from the provider, pauses, or reaches the end — re-read on
 * every step a fill commits and every thread change.
 */
export const mailCoverage = liveValue("mail.coverage", {
  schema: MailCoverageSchema,
  params: ["where"],
});
