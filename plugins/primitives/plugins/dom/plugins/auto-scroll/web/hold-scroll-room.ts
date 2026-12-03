import { SCROLLER_FOLLOWS_ATTR } from "./scroller-marks";

/**
 * A scroller's end held where the viewport's bottom is, so content shrinking
 * under the reader never moves what they see.
 *
 * A scroller whose content gets shorter while the reader is at (or near) its
 * end clamps its offset: everything on screen slides DOWN by however much the
 * content lost — a row marked done at the bottom of a list pulls the rows
 * above it under the pointer, so the next click lands on the wrong row. A
 * shrink announced through {@link holdScrollRoom} is absorbed instead: the
 * scroller's end never comes up past where the viewport's bottom was (its
 * FLOOR), the rows below the leaver move up into its place and an empty
 * space is left at the end.
 *
 * The end is held by a marker, not by measuring what leaves: a 1px box,
 * the scroller's FIRST child, relatively positioned so its bottom sits on the
 * floor (it takes no room in the flow). First, so its place in the flow is
 * the top of the content, which nothing below moves: a last child rides up
 * with the content's end as it shrinks (Mail's rows are in the scroller's
 * flow — measured: a Done at the bottom still moved the list 14 px of 41). The scroll height is then at least
 * the floor whatever the content does, so the caller never says by how much
 * it shrinks — a windowed or nested list cannot always measure that, and an
 * amount too small clamps all the same. Padding would not do: a pane's
 * content overflows from inside a full-height child, below which the
 * scroller's padding sits, far above the content's end.
 *
 * The floor only ever goes up: it follows the viewport's bottom as the
 * reader scrolls up, so the room shrinks with it and nothing on screen moves
 * when it goes. It is never re-measured from the content — a paged list
 * reacting to the scroller (rows released into placeholders, anchoring)
 * changes the content too, and a room that followed it fed the loop. The
 * marker goes once every shrink has landed and the content reaches past the
 * floor (at landing, or at a later scroll).
 */

interface Held {
  /** Where the scroller's end must stay at least (scroll coordinates). */
  floor: number;
  /** Shrinks announced and not landed yet. */
  pending: Set<object>;
  marker: HTMLElement;
  /** The marker's current offset from its place in the flow, px. */
  offset: number;
  onScroll: () => void;
}

const held = new WeakMap<HTMLElement, Held>();

export interface ScrollRoomHold {
  /**
   * The announced shrink has landed in layout (the rows are gone), or will
   * not happen (the motion was cancelled).
   */
  landed(): void;
}

/**
 * Announce that `scroller`'s content is about to get shorter (rows folding
 * away, a section collapsing) and keep the viewport where it is through it.
 * Call it before the shrink reaches layout — the end is held at once — and
 * call `landed()` once it has.
 */
export function holdScrollRoom(scroller: HTMLElement): ScrollRoomHold {
  // A stick-to-bottom follower pins its own bottom: holding its end would
  // only push its bottom away.
  if (scroller.hasAttribute(SCROLLER_FOLLOWS_ATTR)) return NOTHING_HELD;
  let state = held.get(scroller);
  if (state === undefined) {
    const style = getComputedStyle(scroller);
    // No flaw: a grid scroller would give the marker a cell of its own,
    // moving the content; none of the app's scrollers is one today.
    if (style.display.endsWith("grid")) return NOTHING_HELD;
    const marker = document.createElement("div");
    marker.setAttribute("aria-hidden", "true");
    marker.dataset.scrollRoom = "";
    // 1px tall, pulled up by its own height: no room in the flow, and a box
    // with an area (an empty one adds nothing to the scroll height). In a
    // flex scroller its bottom margin takes back the gap it would open.
    const gap = parseFloat(style.rowGap) || 0;
    Object.assign(marker.style, {
      position: "relative",
      height: "1px",
      marginTop: "-1px",
      marginBottom: `${-gap}px`,
      visibility: "hidden",
      pointerEvents: "none",
      overflowAnchor: "none",
    });
    scroller.prepend(marker);
    state = {
      floor: scroller.scrollTop + scroller.clientHeight,
      pending: new Set(),
      marker,
      offset: 0,
      onScroll: () => update(scroller),
    };
    held.set(scroller, state);
    scroller.addEventListener("scroll", state.onScroll, { passive: true });
  }
  const shrink = {};
  state.pending.add(shrink);
  update(scroller);
  return {
    landed: () => {
      const current = held.get(scroller);
      if (current === undefined || !current.pending.delete(shrink)) return;
      update(scroller);
    },
  };
}

const NOTHING_HELD: ScrollRoomHold = { landed: () => undefined };

/**
 * Move the floor up to the viewport's bottom if the reader scrolled up, put
 * the marker's bottom on it, and let go once nothing needs it.
 */
function update(scroller: HTMLElement): void {
  const state = held.get(scroller)!;
  state.floor = Math.min(
    state.floor,
    scroller.scrollTop + scroller.clientHeight,
  );
  const offset =
    state.offset + (state.floor - markerBottom(scroller, state.marker));
  if (Math.abs(offset - state.offset) >= 0.5) {
    state.offset = offset;
    state.marker.style.top = `${offset}px`;
  }
  // The content alone reaches past the floor (the scroll height is not the
  // marker's), and nothing is still landing: let go.
  if (state.pending.size === 0 && scroller.scrollHeight > state.floor + 1) {
    state.marker.remove();
    scroller.removeEventListener("scroll", state.onScroll);
    held.delete(scroller);
  }
}

/** The marker's bottom edge, in the scroller's content coordinates. */
function markerBottom(scroller: HTMLElement, marker: HTMLElement): number {
  return (
    marker.getBoundingClientRect().bottom -
    scroller.getBoundingClientRect().top -
    scroller.clientTop +
    scroller.scrollTop
  );
}
