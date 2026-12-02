import { useRef, useState } from "react";
import { useResizeObserver } from "@plugins/primitives/plugins/dom/plugins/element-size/web";
import { useEventCallback } from "@plugins/primitives/plugins/latest-ref/web";
import { isContentSized } from "../../core";

/** One grid track, named so its pin survives the tracks around it changing.
 *  `pin: false` keeps a content-sized track as given (the row-actions
 *  track: a pinned cluster would be clipped, never truncated). */
export interface KeyedTrack {
  id: string;
  track: string;
  pin?: false;
}

/** A column's pin: its px, for the track it was measured as. */
interface Pin {
  track: string;
  px: number;
}

export interface PinnedTracks {
  /** The grid's tracks: each content-sized one at its pinned px while the
   *  table windows and it has been measured, else as given. */
  tracks: string[];
  /** A windowed body drew rows (never just its probe): call from its layout
   *  effect, so the pins are taken before the first paint. Stable. */
  windowDrawn: () => void;
}

/**
 * Pins a windowed table's content-sized columns (`isContentSized`: `auto`, the
 * default) at the width they are first laid out at. Such a track is sized to
 * the cells in the DOM, and a windowed body draws only the rows near the
 * screen: scrolling mounted and unmounted wide cells, so the column widened
 * and narrowed and every column after it moved (Sonata's Library: the
 * Composer header went x 421 → 321 → 336 px while scrolling).
 *
 * A column is measured once the window has drawn its rows (`windowDrawn`) —
 * the track resolved by the grid as laid out — and every column again only
 * when the table's box changes width (what the columns are given changed, so
 * they may lay out anew from the rows drawn then). Never on a scroll: a cell
 * wider than its pinned column truncates (every cell is `min-w-0`), as in
 * any table whose column has a width — the user can widen it, or fit it to
 * its content, from its header. A pin is per column: a column added, or one
 * whose track changed, is measured alone; the others keep theirs. A plain
 * (unwindowed) table draws every row, so its tracks stay as given and its
 * pins are dropped (a table that windows again measures anew).
 */
export function usePinnedTracks(
  grid: HTMLElement | null,
  given: readonly KeyedTrack[],
  windowed: boolean,
): PinnedTracks {
  const [pins, setPins] = useState<ReadonlyMap<string, Pin> | null>(null);
  // Not windowed: every row is drawn, and pins kept from an earlier window
  // would come back stale when it windows again (a search narrowing the
  // rows, then cleared, after the pane was resized).
  if (!windowed && pins !== null) setPins(null);

  const pinOf = (t: KeyedTrack): number | undefined => {
    if (!windowed || t.pin === false || !isContentSized(t.track)) return;
    const pin = pins?.get(t.id);
    return pin?.track === t.track ? pin.px : undefined;
  };
  const tracks = given.map((t) => {
    const px = pinOf(t);
    return px === undefined ? t.track : `${px}px`;
  });
  const wanted = given.filter(
    (t) => t.pin !== false && isContentSized(t.track),
  );

  /** Measure every pinnable column (`all`) or those without a pin, keeping
   *  every other pin. */
  const measure = (all: boolean): void => {
    if (!grid || wanted.length === 0) return;
    const fresh = all ? wanted : wanted.filter((t) => pinOf(t) === undefined);
    if (fresh.length === 0) return;
    const ids = new Set(fresh.map((t) => t.id));
    // The template drawn now, the columns to measure as given.
    const resolved = resolvedTracks(
      grid,
      given.map((t, i) => (ids.has(t.id) ? t.track : tracks[i]!)),
    );
    // No layout (jsdom, a hidden table): nothing to pin.
    if (resolved === null) return;
    const next = new Map<string, Pin>();
    for (const t of wanted) {
      const kept = pins?.get(t.id);
      if (!ids.has(t.id) && kept) next.set(t.id, kept);
    }
    given.forEach((t, i) => {
      if (!ids.has(t.id)) return;
      const px = resolved[i]!;
      // Exact: rounded up, stretched tracks that fill the box would sum
      // past it and scroll the table sideways by a pixel or two.
      if (px > 0) next.set(t.id, { track: t.track, px });
    });
    setPins((prev) =>
      prev &&
      prev.size === next.size &&
      [...next].every(([id, p]) => {
        const q = prev.get(id);
        return q?.track === p.track && q.px === p.px;
      })
        ? prev
        : next,
    );
  };

  const windowDrawn = useEventCallback(() => {
    if (windowed) measure(false);
  });

  // The box's width: what the columns are given. Its height follows the
  // window's measured rows, which must not re-pin anything. Before paint,
  // like the column fit's own pass.
  const boxWidth = useRef<number | null>(null);
  useResizeObserver(
    () => grid?.parentElement ?? null,
    () => {
      const box = grid?.parentElement;
      if (!box) return;
      const width = box.getBoundingClientRect().width;
      const changed = boxWidth.current !== null && boxWidth.current !== width;
      boxWidth.current = width;
      // A box with no width (a hidden tab) lays nothing out.
      if (changed && width > 0 && windowed) measure(true);
    },
    { deps: [grid, windowed], beforePaint: true },
  );

  return { tracks, windowDrawn };
}

/**
 * What `tracks` resolve to on `grid` from the rows drawn now, px per track:
 * the template swapped in for one synchronous layout read, then put back.
 * `null` when the grid is not laid out — the computed value is then the
 * written template, not one px length per track.
 */
function resolvedTracks(
  grid: HTMLElement,
  tracks: readonly string[],
): number[] | null {
  const previous = grid.style.gridTemplateColumns;
  grid.style.gridTemplateColumns = tracks.join(" ");
  const computed = getComputedStyle(grid).gridTemplateColumns;
  grid.style.gridTemplateColumns = previous;
  const parts = computed.trim().split(/\s+/);
  if (
    parts.length !== tracks.length ||
    !parts.every((p) => /^\d+(\.\d+)?px$/.test(p))
  ) {
    return null;
  }
  return parts.map(parseFloat);
}
