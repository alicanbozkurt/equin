import type { ServerPluginDefinition } from "@plugins/framework/plugins/server-core/core";
import { MirrorSet } from "@plugins/database/plugins/table-mirror/plugins/source/server";
import { ExcludeFromChangeFeed } from "@plugins/network/plugins/live/plugins/change-feed/server";
import { IdKinds } from "@plugins/ids/server";
import { rawEndpointHandler } from "@plugins/infra/plugins/endpoints/server";
import { siteSubscriberIdKind, subscribeEndpoint } from "../core";
import { siteSubscribersMirror } from "./internal/mirror";
import { siteSubscribersSpamRetention } from "./internal/retention";
import { handleSubscribe } from "./internal/routes";
import { siteSubscribers } from "./internal/tables";

// The deploy app's list reads the mirrored copy of this table with it.
export { siteSubscribers } from "./internal/tables";

export default {
  description:
    "Owns site_subscribers: the public POST /api/site-subscribers endpoint (body capped at 2 KB; the address trimmed and lower-cased; honeypot, a send under three seconds or a bot user agent stored as spam and still answered subscribed; 3 per 10 minutes and 10 per day per salted IP hash, the IP never stored; an address already on the list answered subscribed with nothing changed, or re-subscribed if it had left), each address's unsubscribe token, the 30-day spam sweep, and the site_subscribers mirror set the deploy app copies (ip_hash and unsubscribe_token omitted). No email is sent.",
  httpRoutes: {
    [subscribeEndpoint.route]: rawEndpointHandler(
      subscribeEndpoint,
      handleSubscribe,
    ),
  },
  contributions: [
    IdKinds.Kind({ kind: siteSubscriberIdKind }),
    // Public traffic writes it; nothing renders it live here (the deploy
    // app's list reads its mirrored copy).
    ExcludeFromChangeFeed({
      table: siteSubscribers,
      reason:
        "Written by the public signup field; no live-state resource reads it — the deploy app's list reads its mirrored copy (site-mirror), whose own change signal is the mirror's.",
    }),
    MirrorSet(siteSubscribersMirror),
  ],
  register: [siteSubscribersSpamRetention],
} satisfies ServerPluginDefinition;
