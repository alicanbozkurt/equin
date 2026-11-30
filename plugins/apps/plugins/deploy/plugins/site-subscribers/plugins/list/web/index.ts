import type { PluginDefinition } from "@plugins/framework/plugins/web-sdk/core";
import {
  SiteOverview,
  SiteTabs,
} from "@plugins/apps/plugins/deploy/plugins/deployments/web";
import { symbol } from "@plugins/ui/plugins/icons/core";
import { SubscribersCard } from "./components/subscribers-card";
import { SubscribersSection } from "./components/subscribers-section";
import { useSubscribersAvailable } from "./internal/use-subscribers-available";

export default {
  description:
    "Subscribers tab of a site's page, shown only when the deployment's composition ships the site-subscribers intake: every address visitors signed up for product updates with, from this computer's copy of the site's subscribers (site-mirror), as a live DataView paged, searched by address and filtered in SQL (email as a mail link, source, page, subscribed, status, spam reason; views Subscribed / Unsubscribed / Spam), under the copy's freshness line; the Overview's Subscribers card (how many are subscribed, and the newest three) reads the same copy.",
  contributions: [
    SiteTabs.View({
      id: "subscribers",
      title: "Subscribers",
      icon: symbol("groups"),
      component: SubscribersSection,
      useAvailable: useSubscribersAvailable,
    }),
    SiteOverview.Card({
      id: "subscribers",
      column: "side",
      component: SubscribersCard,
    }),
  ],
} satisfies PluginDefinition;
