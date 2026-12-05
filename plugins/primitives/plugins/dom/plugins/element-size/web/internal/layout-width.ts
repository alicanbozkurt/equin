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
  return width + insetOf(style);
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
