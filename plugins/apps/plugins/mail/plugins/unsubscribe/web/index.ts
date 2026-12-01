import type { PluginDefinition } from "@plugins/framework/plugins/web-sdk/core";
import { ThreadItemActions } from "@plugins/apps/plugins/mail/plugins/threads/web";
import { IdKinds } from "@plugins/ids/web";
import { mailUnsubscribeIdKind } from "../core";
import { RowUnsubscribe } from "./internal/unsubscribe-action";

export default {
  description:
    "Mail's Unsubscribe, web half: the thread row's Unsubscribe hover action, before Label, Delete and Done (an Inbox thread whose newest received message offers List-Unsubscribe; never on mail carrying a code or a security alert) — one click and a toast with Undo, the request made by the server only once the undo window is over; a sender with no one-click way opens their page in a new tab; once asked a check (Undo while it waits, then Unsubscribed); the rarely-opened hint (≥ 90% unread over ≥ 10 seen: \"you opened 1 of 26\") in its tooltip only.",
  contributions: [
    IdKinds.Kind({ kind: mailUnsubscribeIdKind }),
    ThreadItemActions({ id: "unsubscribe", component: RowUnsubscribe }),
  ],
} satisfies PluginDefinition;
