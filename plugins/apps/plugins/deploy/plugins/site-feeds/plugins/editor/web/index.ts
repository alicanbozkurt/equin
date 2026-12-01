import type { PluginDefinition } from "@plugins/framework/plugins/web-sdk/core";
import { Pane } from "@plugins/primitives/plugins/pane/web";
import { opensPane } from "@plugins/primitives/plugins/app-shell/web";
import { Deploy } from "@plugins/apps/plugins/deploy/plugins/shell/web";
import { symbol } from "@plugins/ui/plugins/icons/core";
import { investigateSiteFeedPublications } from "./internal/investigate";
import { feedsPane } from "./panes";
import { SiteFeedEditor } from "./slots";
import {
  ItemDestinationLines,
  ItemPublicationChips,
} from "./components/destinations";

export { SiteFeedEditor } from "./slots";
export type {
  PublishedToPart,
  SiteFeedCardProps,
  SiteFeedItemProps,
} from "./slots";

export default {
  description:
    "The Feeds page of the Deploy app (/deploy/feeds, its sidebar entry): one card per feed a plugin of this app declares (SiteFeeds.Feed) — its items on this computer as a live DataView (columns derived from the feed's own fields: its text as the title, its media as thumbnails; state, published, and Published to), New item, and the opened item's editor (the feed's FieldsForm, autosaved; Publish / Publish again / Unpublish / Delete) with its Published to section. Published to — in the row a chip per place, in the opened item a line per place — is the SiteFeedEditor.PublishedTo slot: this plugin contributes the copies of the site (this instance and each deployment shipping the feed's declaring plugin, where the item stands there, its last error, Open, Publish here / Retry — a deployed site said to be published to from main only off main), other plugins the services an item is posted to. A failed publication has an Investigate action. Per-feed settings of what follows a publish show under a feed's list (SiteFeedEditor.FeedSection).",
  slots: {
    feedSection: SiteFeedEditor.FeedSection,
    publishedTo: SiteFeedEditor.PublishedTo,
    "deploy-feeds": feedsPane,
  },
  contributions: [
    investigateSiteFeedPublications,
    // The copies of the site: the first place an item goes.
    SiteFeedEditor.PublishedTo({
      id: "site-copies",
      chips: ItemPublicationChips,
      lines: ItemDestinationLines,
    }),
    Pane.Register({ pane: feedsPane }),
    Deploy.Sidebar({
      id: "feeds",
      title: "Feeds",
      icon: symbol("article"),
      opens: opensPane(feedsPane, {}),
    }),
  ],
} satisfies PluginDefinition;
