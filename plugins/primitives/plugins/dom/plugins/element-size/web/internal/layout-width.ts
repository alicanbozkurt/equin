/**
 * `el`'s LAYOUT border-box width: in its own CSS pixels, fractional,
 * transforms excluded — or 0 when it generates no box.
 *
 * The width a fit decision (does this strip fit, which form to draw) reads.
 * Never `offsetWidth`: it rounds each box to a whole pixel on its own, so a
 * sum of two boxes whose exact total never changes reads differently as the
 * split between them moves — the DataView toolbar's views pill read its room
 * as 368 px drawn as a strip and 369 px drawn as a chip (129.7 + 238.5), and
 * flipped between the two every pass (report-1796430664-d5vkzl). And never
 * `getBoundingClientRect().width`: that is the VISUAL width, scaled by every
 * transform on the element or an ancestor, while a `ResizeObserver` watches
 * the layout box (see adaptive-bar's measure).
 *
 * Read off the computed `width`, the used width of any element that
 * generates a box; one in a `display: none` subtree resolves to `auto`, read
 * as 0.
 */
export function layoutWidthPx(el: Element): number {
  const style = getComputedStyle(el);
  const width = Number.parseFloat(style.width);
  if (!Number.isFinite(width)) return 0;
  if (style.boxSizing === "border-box") return width;
  // A content-box `width` is the content box less any scrollbar gutter.
  return width + insetOf(style) + scrollbarInlinePx(el, style);
}

/** `el`'s LAYOUT border-box height: the block-axis twin of
 *  {@link layoutWidthPx} (fractional, transforms excluded, 0 without a box). */
export function layoutHeightPx(el: Element): number {
  const style = getComputedStyle(el);
  const height = Number.parseFloat(style.height);
  if (!Number.isFinite(height)) return 0;
  if (style.boxSizing === "border-box") return height;
  const borders =
    lengthPx(style.borderTopWidth) + lengthPx(style.borderBottomWidth);
  // A content-box `height` is the content box less any scrollbar gutter.
  const scrollbar =
    el instanceof HTMLElement
      ? Math.max(0, Math.round(el.offsetHeight - el.clientHeight - borders))
      : 0;
  return (
    height +
    lengthPx(style.paddingTop) +
    lengthPx(style.paddingBottom) +
    borders +
    scrollbar
  );
}

/**
 * `el`'s padding-box width less a vertical scrollbar, in layout pixels: what
 * `clientWidth` measures, without rounding the box to a whole pixel — the room
 * a scroller or a clipping row gives its content (padding included). The
 * scrollbar gutter's thickness is the one whole-pixel term
 * ({@link scrollbarInlinePx}): a scrollbar is drawn whole and does not move
 * with what the box holds.
 */
export function clientWidthPx(el: Element): number {
  const style = getComputedStyle(el);
  const width = Number.parseFloat(style.width);
  if (!Number.isFinite(width)) return 0;
  const padding = lengthPx(style.paddingLeft) + lengthPx(style.paddingRight);
  // A content-box `width` already leaves the gutter out.
  if (style.boxSizing !== "border-box") return width + padding;
  const borders =
    lengthPx(style.borderLeftWidth) + lengthPx(style.borderRightWidth);
  return width - borders - scrollbarInlinePx(el, style);
}

/**
 * The inline size of `el`'s vertical scrollbar gutter (a classic scrollbar,
 * or one `scrollbar-gutter: stable` reserves — on an `overflow: hidden` box
 * too), read off `offsetWidth − clientWidth − borders` and rounded: whole
 * pixels, 0 for an overlay scrollbar or a non-HTML element.
 */
function scrollbarInlinePx(el: Element, style: CSSStyleDeclaration): number {
  if (!(el instanceof HTMLElement)) return 0;
  const borders =
    lengthPx(style.borderLeftWidth) + lengthPx(style.borderRightWidth);
  return Math.max(0, Math.round(el.offsetWidth - el.clientWidth - borders));
}

/** `el`'s horizontal padding plus border, in layout pixels: what its box
 *  adds around its content box. */
export function inlineInsetPx(el: Element): number {
  return insetOf(getComputedStyle(el));
}

function insetOf(style: CSSStyleDeclaration): number {
  return (
    lengthPx(style.paddingLeft) +
    lengthPx(style.paddingRight) +
    lengthPx(style.borderLeftWidth) +
    lengthPx(style.borderRightWidth)
  );
}

/** A computed length in px; a non-length (`"normal"`, jsdom's `""`) is 0,
 *  never a `NaN` that would poison every sum. */
export function lengthPx(raw: string): number {
  const px = Number.parseFloat(raw);
  return Number.isFinite(px) ? px : 0;
}
