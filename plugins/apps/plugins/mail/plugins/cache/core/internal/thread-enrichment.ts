import { z } from "zod";
import { liveValue } from "@plugins/network/plugins/live/core";

/**
 * Where one thread stands in the cache's enrichment (its one full read for
 * the enrichers that want it — the attachments' names, later an AI stage):
 * - `reading` — its full read runs now (waiting on the provider's idle
 *   quota included);
 * - `queued` — waiting its turn;
 * - `none` — nothing to do for it: enriched, never wanted, or given up on
 *   this version of the thread.
 */
export const MailThreadEnrichmentStateSchema = z.enum([
  "reading",
  "queued",
  "none",
]);
export type MailThreadEnrichmentState = z.infer<
  typeof MailThreadEnrichmentStateSchema
>;

/**
 * `mail.thread-enrichment` (`{ threadId }`): where the thread's enrichment
 * stands. Read per row ON SCREEN (the thread list's `rowRead`, for a row
 * still to enrich) — and its subscriptions are how the cache knows which
 * threads are on screen: it reads those first (`mailCache.shown`).
 */
export const mailThreadEnrichment = liveValue("mail.thread-enrichment", {
  schema: z.object({ state: MailThreadEnrichmentStateSchema }),
  params: ["threadId"],
});
