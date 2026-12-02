import { z } from "zod";
import { defineEndpoint } from "@plugins/infra/plugins/endpoints/core";

/**
 * Unsubscribes from the sender of a thread's newest received message: queued
 * for the undo window (Settings → Config `mail-compose` › Undo send), then
 * made by the `mail.unsubscribe` job. A sender already left or being left
 * answers that request. A `link`-only sender is refused (400): the user
 * opens their page; so is a one-click sender on a host that cannot POST to
 * it (the website's demo: an unsubscribe mail is sent through the account's
 * own provider instead, which there delivers nowhere).
 */
export const requestMailUnsubscribe = defineEndpoint({
  route: "POST /api/mail/unsubscribe",
  body: z.object({ threadId: z.string().min(1) }),
  response: z.object({
    id: z.string(),
    /** When it goes (ISO): Undo works until then. */
    runAt: z.string(),
  }),
});

/** Takes a queued unsubscribe back (`too-late` once it is being made or made). */
export const undoMailUnsubscribe = defineEndpoint({
  route: "POST /api/mail/unsubscribe/:id/undo",
  response: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("undone") }),
    z.object({ kind: z.literal("too-late") }),
  ]),
});
