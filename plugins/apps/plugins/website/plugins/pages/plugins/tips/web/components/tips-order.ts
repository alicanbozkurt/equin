import { z } from "zod";
import {
  formattedPlainText,
  parseFormattedText,
} from "@plugins/fields/plugins/formatted-text/core";
import type { SiteFeedEntry } from "@plugins/apps/plugins/deploy/plugins/site-feeds/plugins/box/web";
import type { TipsFeed } from "../../core";

export type TipEntry = SiteFeedEntry<TipsFeed["fields"]>;

export const tipSortSchema = z.enum(["new", "old", "az", "shuffle"]);
export type TipSort = z.infer<typeof tipSortSchema>;

export const tipsViewSchema = z.enum(["list", "grid"]);
export type TipsView = z.infer<typeof tipsViewSchema>;

/** Each sort's menu label and the trigger's short name for it. */
export const TIP_SORTS: Record<TipSort, { label: string; short: string }> = {
  new: { label: "Newest first", short: "Newest" },
  old: { label: "Oldest first", short: "Oldest" },
  az: { label: "A to Z", short: "A to Z" },
  shuffle: { label: "Shuffle", short: "Shuffled" },
};

/** A shuffle: one random rank per tip id, dealt again on every reshuffle. */
export type ShuffleRanks = ReadonlyMap<string, number>;

export function dealShuffle(entries: readonly TipEntry[]): ShuffleRanks {
  return new Map(entries.map((e) => [e.id, Math.random()]));
}

/**
 * The tips a reader sees: those whose title or text holds the query (case
 * aside, the text read without its markup), in the picked order. A tip the
 * shuffle has not dealt yet (published since) goes last.
 */
export function visibleTips(
  entries: readonly TipEntry[],
  query: string,
  sort: TipSort,
  ranks: ShuffleRanks,
): TipEntry[] {
  const q = query.trim().toLowerCase();
  const shown =
    q === ""
      ? [...entries]
      : entries.filter((e) =>
          `${e.values.title} ${formattedPlainText(parseFormattedText(e.values.body))}`
            .toLowerCase()
            .includes(q),
        );
  const at = (e: TipEntry) => Date.parse(e.publishedAt);
  const compare: Record<TipSort, (a: TipEntry, b: TipEntry) => number> = {
    new: (a, b) => at(b) - at(a),
    old: (a, b) => at(a) - at(b),
    az: (a, b) => a.values.title.localeCompare(b.values.title),
    shuffle: (a, b) => (ranks.get(a.id) ?? 2) - (ranks.get(b.id) ?? 2),
  };
  return shown.sort(compare[sort]);
}
