import type { ComponentType } from "react";
import { defineRenderSlot } from "@plugins/primitives/plugins/slot-render/web";
import type { SiteFeedDecl } from "@plugins/apps/plugins/deploy/plugins/site-feeds/core";
import type { PluginId } from "@plugins/framework/plugins/plugin-id/core";
import type { SiteFeedItemRow } from "../core";

/** What a feed card's section is handed: the feed, and the item open in it (null: none). */
export interface SiteFeedCardProps {
  feed: SiteFeedDecl;
  openItemId: string | null;
}

/** What an item's part is handed: the item's live row, its feed and the plugin declaring it. */
export interface SiteFeedItemProps {
  item: SiteFeedItemRow;
  feed: SiteFeedDecl;
  pluginId: PluginId;
}

/**
 * One kind of place an item goes, in its **Published to**: the copies of the
 * site (the editor's own contribution), a service it is posted to
 * (`site-feeds/syndication`) — the editor names none but its own.
 *
 * - `chips` — in the item's list row, one small chip per place;
 * - `lines` — in the opened item, one line per place: its state, its last
 *   error, and what to do there (Open, Publish here, Post, Retry).
 */
export interface PublishedToPart {
  chips: ComponentType<SiteFeedItemProps>;
  lines: ComponentType<SiteFeedItemProps>;
}

/**
 * Where an item is and what else follows a publish, on the Feeds page:
 *
 * - `FeedSection` — under a feed's items list (per-feed settings);
 * - `PublishedTo` — every place an item goes, in its row's Published to
 *   column and the opened item's Published to section.
 */
export const SiteFeedEditor = {
  FeedSection: defineRenderSlot<{
    component: ComponentType<SiteFeedCardProps>;
  }>(),
  PublishedTo: defineRenderSlot<PublishedToPart>(),
};
