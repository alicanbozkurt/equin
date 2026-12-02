import type { ServerPluginDefinition } from "@plugins/framework/plugins/server-core/core";
import { MailRowDerivers } from "@plugins/apps/plugins/mail/plugins/cache/server";
import { IdKinds } from "@plugins/ids/server";
import { implement } from "@plugins/infra/plugins/endpoints/server";
import {
  mailUnsubscribeIdKind,
  requestMailUnsubscribe,
  undoMailUnsubscribe,
} from "../core";
import { unsubscribeDeriver } from "./internal/deriver";
import { mailUnsubscribeJob, unsubscriber } from "./internal/served";

export { _mailSenderOpens, _mailUnsubscribes } from "./internal/tables";
export {
  createUnsubscriber,
  UnsubscribeRefusedError,
  type Unsubscriber,
  type UnsubscriberDeps,
} from "./internal/requests";
export {
  MailUnsubscribe,
  type MailOneClickTransport,
} from "./internal/one-click";

export default {
  description:
    "Mail's Unsubscribe, server half: the mail_unsubscribes (each request: its sender, how — RFC 8058 one-click POST or an unsubscribe mail — and where it stands) and mail_sender_opens (each received message carrying List-Unsubscribe, read or not: the rarely-opened hint's counts) tables, and the Mail cache's row deriver answering every thread's carried unsubscribe column — how its newest received message's sender can be left (one-click, mailto, or only their page), the sender's seen / opened counts and its latest request's state. POST /api/mail/unsubscribe (a thread's sender left after the undo window — compose's undo-send delay — one standing request per sender) and its undo, and the mail.unsubscribe job that makes it: the one-click POST through this host's MailUnsubscribe.OneClick transport (the computer's; refused up front on a host with none, such as the website's demo), or an unsubscribe mail sent from the account through the provider (unsigned, looked up before any resend); given up, the row says why and a notification links the thread.",
  contributions: [
    IdKinds.Kind({ kind: mailUnsubscribeIdKind }),
    MailRowDerivers.Deriver(unsubscribeDeriver),
  ],
  httpRoutes: {
    [requestMailUnsubscribe.route]: implement(
      requestMailUnsubscribe,
      ({ body }) => unsubscriber.request(body.threadId),
    ),
    [undoMailUnsubscribe.route]: implement(undoMailUnsubscribe, ({ params }) =>
      unsubscriber.undo(params.id),
    ),
  },
  register: [mailUnsubscribeJob],
} satisfies ServerPluginDefinition;
