import type { ServerPluginDefinition } from "@plugins/framework/plugins/server-core/core";
import { implement } from "@plugins/infra/plugins/endpoints/server";
import { MailRowDerivers } from "@plugins/apps/plugins/mail/plugins/cache/server";
import { setMailPin } from "../core";
import { pinsDeriver } from "./internal/deriver";
import { setMark } from "./internal/pin";

export { _mailPins } from "./internal/tables";

export default {
  description:
    "Mail pins and locks, server half: the mail_pins table (user data, kept in backups and forks — the provider has neither), POST /api/mail/pins (set or clear a thread's lock or pin, its rows redrawn) and the Mail cache's row deriver answering every thread row's Locked and Pinned columns — a mark held while the thread is in the Inbox, dropped once a summary shows it out (Delete, Spam, here or in the provider's own app). A locked thread's Done is off (its own and every Done all's); a pinned one keeps its own row, out of its bundle (the threads list).",
  contributions: [MailRowDerivers.Deriver(pinsDeriver)],
  httpRoutes: {
    [setMailPin.route]: implement(setMailPin, async ({ body }) => {
      await setMark(body.threadId, body.mark, body.on);
    }),
  },
} satisfies ServerPluginDefinition;
