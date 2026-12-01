import type { PluginDefinition } from "@plugins/framework/plugins/web-sdk/core";
import { SiteFeedEditor } from "@plugins/apps/plugins/deploy/plugins/site-feeds/plugins/editor/web";
import { AlsoPostTo } from "./components/also-post-to";
import {
  ItemSyndicationChips,
  ItemSyndicationLines,
} from "./components/item-syndications";
import { SyndicationTargets } from "./slots";
import { investigateSyndications } from "./internal/investigate";

export { SyndicationTargets } from "./slots";
export type { SyndicationTargetWebContribution } from "./slots";

export default {
  description:
    "Posting a site feed's items elsewhere, on the Deploy app's Feeds page: the SyndicationTargets.Target slot a target plugin contributes its declaration to (label, icon, settings fields — nothing here names a target); under each feed, Also post to — every target switched on or off and set up with its own fields (a secret shown only as set or not), or why the feed cannot be cross-posted; in each item's Published to (its row's chips, the opened item's lines) every target it is on or should be — posted, sending, failed, or Not posted while a switched-on target holds none yet — with its last error, Open (the post's link) and Post / Retry; per target, Send test post — the open item posted with the settings as saved, recording nothing, the target's answer (its post's link) shown.",
  slots: SyndicationTargets,
  contributions: [
    investigateSyndications,
    SiteFeedEditor.FeedSection({ id: "syndication", component: AlsoPostTo }),
    // Each service an item is posted to, beside the copies of the site.
    SiteFeedEditor.PublishedTo({
      id: "syndication",
      chips: ItemSyndicationChips,
      lines: ItemSyndicationLines,
    }),
  ],
} satisfies PluginDefinition;
