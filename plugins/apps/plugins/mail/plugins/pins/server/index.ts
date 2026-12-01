import type { ServerPluginDefinition } from "@plugins/framework/plugins/server-core/core";
import { implement } from "@plugins/infra/plugins/endpoints/server";
import { MailRowDerivers } from "@plugins/apps/plugins/mail/plugins/cache/server";
import { setMailPin } from "../core";
import { pinsDeriver } from "./internal/deriver";
import { setPin } from "./internal/pin";

export { _mailPins } from "./internal/tables";

export default {
  description:
    "Mail pins, server half: the mail_pins table (user data, kept in backups and forks — the provider has no pin), POST /api/mail/pins (pin or unpin a thread, its rows redrawn) and the Mail cache's row deriver answering every thread row's Pinned column — a pin held while the thread is in the Inbox, dropped once a summary shows it out (Done, Delete, Spam, here or in the provider's own app). A Done all over a section leaves pinned threads (cache, POST /api/mail/threads/apply-span).",
  contributions: [MailRowDerivers.Deriver(pinsDeriver)],
  httpRoutes: {
    [setMailPin.route]: implement(setMailPin, async ({ body }) => {
      await setPin(body.threadId, body.pinned);
    }),
  },
} satisfies ServerPluginDefinition;
