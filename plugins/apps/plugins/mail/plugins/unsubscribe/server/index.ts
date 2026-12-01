import type { ServerPluginDefinition } from "@plugins/framework/plugins/server-core/core";
import { MailRowDerivers } from "@plugins/apps/plugins/mail/plugins/cache/server";
import { IdKinds } from "@plugins/ids/server";
import { mailUnsubscribeIdKind } from "../core";
import { unsubscribeDeriver } from "./internal/deriver";

export { _mailSenderOpens, _mailUnsubscribes } from "./internal/tables";
export {
  createUnsubscriber,
  UnsubscribeRefusedError,
  type Unsubscriber,
  type UnsubscriberDeps,
} from "./internal/requests";

export default {
  description:
    "Mail's Unsubscribe, server half: the mail_unsubscribes (each request: its sender, how — RFC 8058 one-click POST or an unsubscribe mail — and where it stands) and mail_sender_opens (each received message carrying List-Unsubscribe, read or not: the rarely-opened hint's counts) tables, and the Mail cache's row deriver answering every thread's carried unsubscribe column — how its newest received message's sender can be left (one-click, mailto, or only their page), the sender's seen / opened counts and its latest request's state.",
  contributions: [
    IdKinds.Kind({ kind: mailUnsubscribeIdKind }),
    MailRowDerivers.Deriver(unsubscribeDeriver),
  ],
} satisfies ServerPluginDefinition;
