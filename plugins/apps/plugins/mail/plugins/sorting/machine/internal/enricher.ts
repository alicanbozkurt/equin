import { z } from "zod";
import { defineMailEnricher } from "@plugins/apps/plugins/mail/plugins/cache/server";
import { sortingEnabled } from "../../server/internal/deriver";
import { queueForModel } from "../../server/internal/stage2";
import { kickModel } from "./model-job";

// Stage 2's full read (Mail v2 design §1, "Stage 2"): the cache's enricher
// seam, so a thread is read in full ONCE — the read the reader opens
// instantly afterwards and the attachment chips share — in the cache's
// order (rows on screen first, at speculative priority). Its result is only
// that the thread's messages were handed to the model: the model call runs
// in the `mail-sorting.model` job, so a slow call or a usage limit never
// holds the run that reads every enricher's threads.

const SortingEnrichmentSchema = z.object({
  /** Messages queued for the model by this read. */
  queued: z.number().int(),
});

export const sortingEnricher = defineMailEnricher({
  id: "sorting",
  label: "Sorting",
  // A thread whose newest received message is not sorted (stage 1 left it,
  // or it has no sort yet: read before sorting was on). One already queued
  // has this enricher's result for its messages, so it is not read again.
  wants: (_summary, derived) =>
    sortingEnabled() && derived.sortState === "sorting",
  derive: async (_content, { accountId, summary }) => {
    const queued = await queueForModel(accountId, [summary]);
    if (queued > 0) await kickModel();
    return { data: { queued } };
  },
  schema: SortingEnrichmentSchema,
});
