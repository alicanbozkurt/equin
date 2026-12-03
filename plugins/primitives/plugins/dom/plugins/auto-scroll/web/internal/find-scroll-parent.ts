import { pageStylesApplied } from "@plugins/primitives/plugins/dom/plugins/page-styles/web";

const SCROLLABLE_OVERFLOW = new Set(["auto", "scroll", "overlay"]);

export interface FindScrollParentOptions {
  /** Which axis the caller intends to scroll. Default `"y"`. */
  axis?: "y" | "x";
  /**
   * Also require the candidate to CURRENTLY overflow on `axis` (`scrollHeight >
   * clientHeight`, or the width pair for `"x"`), not merely to be styled
   * scrollable. Default `false`.
   *
   * A consumer that only *reads* a scroll offset (windowing) wants the styled
   * ancestor even while its content happens to fit — it will overflow as rows
   * arrive. A consumer that *drives* the scroll wants the one that can actually
   * move: without this, an edge auto-scroll loop would spin at 60fps against an
   * ancestor whose scrollTop never budges — an absorbed failure, indistinguishable
   * from "the user parked at the bottom".
   */
  requireOverflowing?: boolean;
}

/**
 * Walk up from `el` to the nearest ancestor that scrolls on `axis`.
 *
 * Runtime discovery rather than threading a ref down from whoever owns the
 * scroll: mode-agnostic, so the same call resolves correctly whether the
 * consumer owns its scroll (a surface-mode data-view's own bounded body, an
 * editor mounted in a pane) or is embedded inside a larger scroller (a
 * tabbed-view tab, a detail pane, a demo page) — where the *outer* scroller is
 * the match. Threading a ref would instead force every host to know it is
 * hosting a scroll consumer.
 *
 * Falls back to the document scroller, so a caller is never left with nothing.
 *
 * Throws {@link ScrollParentUnknownError} while the page's stylesheet has not
 * applied yet (`dom/page-styles`): no `overflow` rule applies then, so the walk
 * would answer the document — a valid-looking scroller that never scrolls (the
 * website's plugin-system page froze in a tab reloaded in the background,
 * 2026-12-01). A caller that may run then (at mount, in a layout effect, in a
 * snapshot) waits: `usePageStylesApplied()` in its effect's deps, or
 * `whenPageStylesApplied`. One reading on a user's input never meets it — the
 * page shows nothing to act on until the stylesheet applies.
 */
export function findScrollParent(
  el: HTMLElement | null,
  opts?: FindScrollParentOptions,
): HTMLElement {
  // No flaw: computed styles have no answer before the stylesheet applies, and a sync read cannot wait;
  // callers that may run then wait on page-styles (see above).
  if (!pageStylesApplied()) throw new ScrollParentUnknownError();
  const axis = opts?.axis ?? "y";
  let node = el?.parentElement ?? null;
  while (node) {
    const style = getComputedStyle(node);
    const overflow = axis === "y" ? style.overflowY : style.overflowX;
    if (
      SCROLLABLE_OVERFLOW.has(overflow) &&
      (!opts?.requireOverflowing || overflows(node, axis))
    ) {
      return node;
    }
    node = node.parentElement;
  }
  // The document's scroller; a document with none named (no standards-mode
  // root yet, jsdom) scrolls its root element.
  return (document.scrollingElement ?? document.documentElement) as HTMLElement;
}

/** Does `node` currently have content to scroll on `axis`? */
function overflows(node: HTMLElement, axis: "y" | "x"): boolean {
  return axis === "y"
    ? node.scrollHeight > node.clientHeight
    : node.scrollWidth > node.clientWidth;
}

/** {@link findScrollParent} was asked before the page's stylesheet applied. */
export class ScrollParentUnknownError extends Error {
  constructor() {
    super(
      "findScrollParent: the page's stylesheet has not applied yet, so no ancestor scrolls yet and the answer would be the document. Wait for it: usePageStylesApplied() in the effect's deps, or whenPageStylesApplied (primitives/dom/page-styles).",
    );
    this.name = "ScrollParentUnknownError";
  }
}
