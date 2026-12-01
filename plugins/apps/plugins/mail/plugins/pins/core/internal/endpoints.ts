import { z } from "zod";
import { defineEndpoint } from "@plugins/infra/plugins/endpoints/core";

/**
 * Pins or unpins one thread of the account Mail reads. Answered once the pin
 * is stored and the thread's rows notified (its `pinned` column moved).
 */
export const setMailPin = defineEndpoint({
  route: "POST /api/mail/pins",
  body: z.object({ threadId: z.string().min(1), pinned: z.boolean() }),
});
