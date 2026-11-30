import type { ServerPluginDefinition } from "@plugins/framework/plugins/server-core/core";
import { siteSubscribersListServed } from "./internal/served";

export default {
  description:
    "Serves deploy-site-subscribers.list: a deployed site's product-updates subscribers as a live window over this computer's copy of the site's site_subscribers (site-mirror's replica of the intake's mirror set, without ip_hash and unsubscribe_token) — newest first, each with its status (subscribed / unsubscribed / spam, derived in SQL), filtered, searched, grouped and counted in SQL on the copy, re-read whenever a sync applies a page.",
  contributions: [...siteSubscribersListServed.declare],
} satisfies ServerPluginDefinition;
