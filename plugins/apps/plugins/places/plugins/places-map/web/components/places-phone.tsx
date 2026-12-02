import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useDataViewControls } from "@plugins/primitives/plugins/data-view/web";
import { DATA_VIEW_HEADER_OFFSET_VAR } from "@plugins/primitives/plugins/data-view/core";
import { spaceLength } from "@plugins/primitives/plugins/css/plugins/space-ramp/core";
import {
  BottomSheet,
  Button,
  DetentSheet,
  type SheetDetent,
} from "@plugins/primitives/plugins/css/plugins/ui-kit/web";
import { OverlayInteractive } from "@plugins/primitives/plugins/css/plugins/overlay/web";
import { Scroll } from "@plugins/primitives/plugins/css/plugins/scroll/web";
import { Line } from "@plugins/primitives/plugins/css/plugins/line/web";
import { Text } from "@plugins/primitives/plugins/css/plugins/text/web";
import { useResizeObserver } from "@plugins/primitives/plugins/dom/plugins/element-size/web";
import { useLatestRef } from "@plugins/primitives/plugins/latest-ref/web";
import { symbol } from "@plugins/ui/plugins/icons/core";
import { Icon } from "@plugins/ui/plugins/icons/web";
import { tagColor } from "@plugins/tag-tree/plugins/engine/core";
import { TagMark } from "@plugins/tag-tree/plugins/picker/web";
import type {
  Place,
  PlaceTag,
} from "@plugins/apps/plugins/places/plugins/places-core/core";
import {
  applySidebarState,
  includedTags,
  sidebarState,
  toggleTag,
} from "../../core";
import { PlacesPanel, type PlacesPanelProps } from "./places-panel";
import { TagSidebar } from "./tag-sidebar";

const tagsIcon = symbol("label");

/** What the phone's chrome covers of the map, in px from each edge. */
export interface PhoneCover {
  top: number;
  bottom: number;
}

/**
 * How much of the sheet its peek shows: the list's header and the start of
 * its first row; a card's name, kind and rating.
 */
const LIST_PEEK = 148;
const CARD_PEEK = 200;

/**
 * The Places screen on a phone — the surface's `asideEnd`, drawn bare over
 * the whole map (data-view's phone rule for an overlay surface), inside the
 * presets DataView's controls. One surface at a time:
 *
 * - **The chips** under the search pill: the filter (the whole tag tree in a
 *   sheet, a count while tags are picked), Want to go, Been, then the
 *   top-level tags — each a view onto the sidebar's filter state
 *   (`toggleTag`), so a chip and the filter sheet's tree agree.
 * - **One sheet** standing on the bottom edge (`DetentSheet`: peek / half /
 *   full): the places in view, or — once a place is selected — its card,
 *   raised to half so its pin shows above it (the map pans a covered
 *   selection into what the sheet leaves). Thrown down, a card closes back to
 *   the list.
 * - `onCover` reports what the chips and the sheet cover, for the map's
 *   padding (the fit, the selection's pan, "in view").
 */
export function PlacesPhoneChrome({
  places,
  tags,
  panel,
  card,
  onCloseCard,
  onCover,
}: {
  places: readonly Place[];
  tags: readonly PlaceTag[];
  /** The list's props (the side panel's, drawn as the sheet's list). */
  panel: Omit<PlacesPanelProps, "form" | "drill" | "onBack">;
  /** The open place's card in its sheet frame, keyed by what it shows — or null: the list. */
  card: { key: string; node: ReactNode } | null;
  onCloseCard: () => void;
  onCover: (cover: PhoneCover) => void;
}): ReactNode {
  const [filterOpen, setFilterOpen] = useState(false);
  // The sheet rests at its peek over the list; a card opening raises it to
  // half (its pin above it), and closing lowers it back.
  const [detent, setDetent] = useState<SheetDetent>(
    card === null ? "peek" : "half",
  );
  const cardKey = card?.key ?? null;
  const [seenCard, setSeenCard] = useState(cardKey);
  if (seenCard !== cardKey) {
    setSeenCard(cardKey);
    if (cardKey === null) setDetent("peek");
    else if (seenCard === null || detent === "peek") setDetent("half");
  }

  // Where the chips end (the map's top padding) and where they start (the
  // full sheet stops under the search, over them). The chips' box runs from
  // the surface's top, the band's height its padding, so it resizes — and is
  // measured again — when the band does (a move alone resizes nothing).
  const chipsRef = useRef<HTMLDivElement>(null);
  const rowRef = useRef<HTMLDivElement>(null);
  const [chips, setChips] = useState<{ top: number; bottom: number } | null>(
    null,
  );
  useResizeObserver([chipsRef], () => {
    const el = chipsRef.current;
    const row = rowRef.current;
    if (el === null || row === null) return;
    const next = { top: row.offsetTop, bottom: el.offsetHeight };
    setChips((prev) =>
      prev?.top === next.top && prev.bottom === next.bottom ? prev : next,
    );
  });
  // The sheet's height at rest — up to half: pulled up full, the list it
  // shows is still what the map showed under it.
  const [sheetCover, setSheetCover] = useState(0);
  const latestOnCover = useLatestRef(onCover);
  const chipsBottom = chips?.bottom ?? 0;
  useEffect(() => {
    latestOnCover.current({ top: chipsBottom, bottom: sheetCover });
  }, [chipsBottom, sheetCover, latestOnCover]);

  return (
    <>
      <div
        ref={chipsRef}
        // Under the search pill (the band's measured height), the band's
        // gutter shared.
        style={{
          paddingTop: `calc(var(${DATA_VIEW_HEADER_OFFSET_VAR}) - ${spaceLength("sm")})`,
        }}
      >
        <div ref={rowRef}>
          <FilterChips tags={tags} onOpenFilter={() => setFilterOpen(true)} />
        </div>
      </div>
      {chips === null ? null : (
        <DetentSheet
          label={card === null ? "Places in view" : "Place"}
          detent={detent}
          onDetentChange={setDetent}
          peek={card === null ? LIST_PEEK : CARD_PEEK}
          top={chips.top}
          {...(card === null ? {} : { onDismiss: onCloseCard })}
          onCoverChange={(px) => {
            if (detent !== "full") setSheetCover(px);
          }}
        >
          {card === null ? (
            <PlacesPanel
              {...panel}
              form="sheet"
              drill={null}
              onBack={onCloseCard}
            />
          ) : (
            card.node
          )}
        </DetentSheet>
      )}
      <BottomSheet title="Tags" open={filterOpen} onOpenChange={setFilterOpen}>
        <TagSidebar places={places} tags={tags} form="sheet" />
      </BottomSheet>
    </>
  );
}

/**
 * The chips under the search: the filter's trigger (with how many tags are
 * picked), the two roles, then every top-level tag. Each toggles its tag in
 * the active preset's filter the way a click on its row in the tree does.
 */
function FilterChips({
  tags,
  onOpenFilter,
}: {
  tags: readonly PlaceTag[];
  onOpenFilter: () => void;
}): ReactNode {
  const { filter: controller } = useDataViewControls();
  const { filter, setFilter } = controller;
  const state = useMemo(() => sidebarState(filter), [filter]);
  const picked = new Set(includedTags(state));
  const picks = picked.size + state.exclude.length;
  // The roles first (Want to go, Been), then the other roots in tree order.
  const roots = tags
    .filter((t) => t.parentId === null)
    .sort((a, b) => (a.rank < b.rank ? -1 : a.rank > b.rank ? 1 : 0));
  const shown = [
    ...(["want", "been"] as const).flatMap((role) =>
      roots.filter((t) => t.role === role),
    ),
    ...roots.filter((t) => t.role === null),
  ];
  return (
    <Scroll axis="x" hideScrollbar className="clip-room-for-hit-areas-y">
      <Line className="gap-xs px-md">
        <OverlayInteractive>
          <Button
            variant="floating"
            shape="pill"
            aria-label={picks > 0 ? `Tags — ${picks} picked` : "Tags"}
            onClick={onOpenFilter}
          >
            <Icon icon={tagsIcon} />
            {picks > 0 ? <Text variant="count">{picks}</Text> : null}
          </Button>
        </OverlayInteractive>
        {shown.map((tag) => {
          const on = picked.has(tag.id);
          const color = tagColor(tag.id, tags);
          return (
            <OverlayInteractive key={tag.id}>
              <Button
                variant="floating"
                shape="pill"
                aria-pressed={on}
                onClick={() =>
                  setFilter(
                    applySidebarState(filter, toggleTag(state, tag.id, tags)),
                  )
                }
                // The tag's colour is user data: painted through `style`.
                style={
                  on
                    ? {
                        background: `color-mix(in srgb, ${color} 16%, var(--popover))`,
                        color: `color-mix(in srgb, ${color} 70%, black)`,
                        boxShadow: `0 0 0 1.5px color-mix(in srgb, ${color} 55%, transparent)`,
                      }
                    : undefined
                }
              >
                <TagMark tag={tag} tags={tags} />
                {tag.name}
              </Button>
            </OverlayInteractive>
          );
        })}
      </Line>
    </Scroll>
  );
}
