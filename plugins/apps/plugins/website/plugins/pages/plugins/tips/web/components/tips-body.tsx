import { useEffect, useMemo, useState } from "react";
import { z } from "zod";
import { ResourceErrorInline } from "@plugins/network/plugins/live/plugins/live-state/web";
import { Text } from "@plugins/primitives/plugins/css/plugins/text/web";
import { Loading } from "@plugins/primitives/plugins/loading/web";
import { keptPart } from "@plugins/primitives/plugins/kept-state/core";
import {
  defineKept,
  useKept,
} from "@plugins/primitives/plugins/kept-state/web";
import { symbol } from "@plugins/ui/plugins/icons/core";
import { Icon } from "@plugins/ui/plugins/icons/web";
import {
  WebsiteBand,
  WebsiteChrome,
  WebsiteHero,
} from "@plugins/apps/plugins/website/plugins/shell/web";
import { useSiteFeed } from "@plugins/apps/plugins/deploy/plugins/site-feeds/plugins/box/web";
import { tipsFeed } from "../../core";
import { tipsPane } from "../panes";
import { TipsBulb } from "./tips-bulb";
import { TipsBar } from "./tips-bar";
import { TipsList } from "./tips-list";
import { TipsGrid } from "./tips-grid";
import { TipDialog } from "./tip-dialog";
import {
  dealShuffle,
  tipSortSchema,
  tipsViewSchema,
  visibleTips,
  type ShuffleRanks,
  type TipEntry,
  type TipSort,
  type TipsView,
} from "./tips-order";
import "./tips.css";

/** Where the reader was looking, how they sorted and how they read: kept per pane. */
const tipsQuery = defineKept({
  owner: "website.tips.query",
  tier: "view",
  schema: z.string(),
});
const tipsSort = defineKept({
  owner: "website.tips.sort",
  tier: "view",
  schema: tipSortSchema,
});
const tipsView = defineKept({
  owner: "website.tips.view",
  tier: "view",
  schema: tipsViewSchema,
});

const clearIcon = symbol("close");

/**
 * The tips page's body: the heading, the bar (search, sort, List / Grid), then
 * the published tips as the reader asked, inside `WebsiteChrome`. Its content
 * is the site's own (`apps/deploy/site-feeds`): written and published from the
 * Deploy app, read live from the box. Loading, a failed read and an empty feed
 * are each said, never an empty list. Its own chunk (`websitePagePart`).
 */
export function TipsBody() {
  const feed = useSiteFeed(tipsFeed);
  return (
    <WebsiteChrome pane={tipsPane}>
      <WebsiteHero
        kind="page"
        icon={<TipsBulb className="website-tips-heading-bulb" />}
        lead="Tips"
        lede="Small things equin can do that you might not have found yet."
      />
      <WebsiteBand section="tips" rhythm="page-body">
        {feed.status === "loading" ? (
          <Loading variant="cards" count={2} />
        ) : feed.status === "error" ? (
          <ResourceErrorInline
            variant="block"
            error={feed.error}
            refetch={feed.refetch}
          />
        ) : feed.data.length === 0 ? (
          <Text as="p" variant="body" tone="muted" className="text-center">
            No tips yet. The first one is on its way.
          </Text>
        ) : (
          <TipsReader entries={feed.data} />
        )}
      </WebsiteBand>
    </WebsiteChrome>
  );
}

/** The published tips, searched, sorted and laid out as the reader picked. */
function TipsReader({ entries }: { entries: readonly TipEntry[] }) {
  const queryKept = useKept(tipsQuery, "");
  const [query, setQuery] = queryKept;
  const [sort, setSort] = useKept(tipsSort, "new" as TipSort);
  const [view, setView] = useKept(tipsView, "list" as TipsView);
  // A shuffle is this visit's own: dealt on the first render that shows it
  // (a kept "shuffle" coming back after a reload deals afresh).
  const [ranks, setRanks] = useState<ShuffleRanks>(() => dealShuffle(entries));
  const { tip } = tipsPane.useParams();
  const setParams = tipsPane.useSetParams();

  const tips = useMemo(
    () => visibleTips(entries, query, sort, ranks),
    [entries, query, sort, ranks],
  );

  // A permalink to a tip the search hides clears the search, so it shows.
  const hidden =
    tip !== undefined &&
    entries.some((e) => e.id === tip) &&
    !tips.some((e) => e.id === tip);
  useEffect(() => {
    if (hidden) setQuery("");
  }, [hidden, setQuery]);

  const open = view === "grid" ? tips.find((e) => e.id === tip) : undefined;

  return (
    <div className="website-tips">
      <TipsBar
        query={keptPart(queryKept)}
        sort={sort}
        onSort={(next) => {
          if (next === "shuffle") setRanks(dealShuffle(entries));
          setSort(next);
        }}
        onReshuffle={() => setRanks(dealShuffle(entries))}
        view={view}
        onView={setView}
      />
      {tips.length === 0 ? (
        <div className="website-tips-empty">
          <p>No tip matches “{query.trim()}”.</p>
          <button
            type="button"
            className="website-tip-action"
            onClick={() => setQuery("")}
          >
            <Icon icon={clearIcon} active />
            <span>Clear search</span>
          </button>
        </div>
      ) : (
        // Keyed by the view, so a switch replays the list's fade-in.
        <div key={view} className="website-tips-swap">
          {view === "grid" ? (
            <TipsGrid tips={tips} />
          ) : (
            <TipsList tips={tips} focused={tip} />
          )}
        </div>
      )}
      {open && (
        <TipDialog
          tips={tips}
          entry={open}
          onClose={() => setParams({ tip: undefined })}
        />
      )}
    </div>
  );
}
