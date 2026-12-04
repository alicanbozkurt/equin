/** A box in viewport coordinates (a plain copy of a DOMRect's geometry). */
export interface HintRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** Room left around an anchor by the spotlight cut-out, the halo and the card. */
export const ANCHOR_PADDING = 6;

export function inflate(rect: HintRect, by: number): HintRect {
  return {
    x: rect.x - by,
    y: rect.y - by,
    width: rect.width + 2 * by,
    height: rect.height + 2 * by,
  };
}

/**
 * `rect` kept `margin` inside a `width`×`height` frame: each edge past the
 * frame's inset edge is pulled back to it (a rect wholly outside collapses to
 * no size on that edge). A ring drawn `margin` outside the result is then
 * whole inside the frame.
 */
export function keepInside(
  rect: HintRect,
  frame: { readonly width: number; readonly height: number },
  margin: number,
): HintRect {
  const [x, width] = clampSpan(rect.x, rect.width, frame.width, margin);
  const [y, height] = clampSpan(rect.y, rect.height, frame.height, margin);
  return { x, y, width, height };
}

function clampSpan(
  start: number,
  size: number,
  frame: number,
  margin: number,
): [number, number] {
  const lo = Math.min(Math.max(start, margin), frame - margin);
  const hi = Math.max(Math.min(start + size, frame - margin), lo);
  return [lo, hi - lo];
}

export function rectOf(el: Element): HintRect {
  const r = el.getBoundingClientRect();
  return { x: r.x, y: r.y, width: r.width, height: r.height };
}

export function sameRect(a: HintRect | null, b: HintRect | null): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return (
    a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height
  );
}
