import { cn } from "@plugins/primitives/plugins/css/plugins/ui-kit/web";
import type React from "react";

/** Which axis (or both) to clip. */
export type ClipAxis = "both" | "x" | "y";

const CLIP_CLASS: Record<ClipAxis, string> = {
  // An inline clip is not a surface region: `part-reset` keeps a surface part
  // inside it (`primitives/css/surface-parts`) from stepping out by a region's
  // distance into the clipped edge, and `bleed-stop` keeps a markdown table
  // inside from bleeding past it (scroll's bleed region) where it would be cut
  // off. A block-only clip clips nothing sideways.
  both: "overflow-hidden part-reset bleed-stop",
  x: "overflow-x-hidden part-reset bleed-stop",
  y: "overflow-y-hidden",
};

/**
 * `stickyThrough`: the same clip as `overflow: clip`, which — unlike
 * `overflow: hidden` — makes no scroll container. A `position: sticky`
 * descendant pins to the nearest scroll container, so inside an
 * `overflow-hidden` box it pins to that box (which never scrolls) and never
 * moves; under `overflow-clip` it pins to the real scroller outside, still
 * painted within the clip (a card whose open header stays pinned while its
 * body scrolls). The other difference: no block formatting context of its
 * own (a child's margin can collapse through it).
 */
const STICKY_THROUGH_CLASS: Record<ClipAxis, string> = {
  both: "overflow-clip part-reset bleed-stop",
  x: "overflow-x-clip part-reset bleed-stop",
  y: "overflow-y-clip",
};

/**
 * The pure clip + fill class map — single source of truth, exported so the
 * component and the pure test share one definition. `fill` adds the same
 * axis-aware flex-child fill pair `Scroll` uses: `min-w-0 flex-1` on the `x`
 * axis, `min-h-0 flex-1` otherwise — for a clipped pane that must fill its flex
 * parent.
 */
export function clipClasses(opts: {
  axis: ClipAxis;
  fill: boolean;
  stickyThrough?: boolean;
}): string {
  return [
    (opts.stickyThrough === true ? STICKY_THROUGH_CLASS : CLIP_CLASS)[
      opts.axis
    ],
    opts.fill
      ? opts.axis === "x"
        ? "min-w-0 flex-1"
        : "min-h-0 flex-1"
      : null,
  ]
    .filter(Boolean)
    .join(" ");
}

export interface ClipProps extends React.HTMLAttributes<HTMLElement> {
  /** Which axis to clip. Defaults to `both`. */
  axis?: ClipAxis;
  /** Emit the flex-child fill pair (`min-h-0 flex-1`, or `min-w-0 flex-1` on the
   *  `x` axis) so the clipped pane fills its flex parent. Defaults to false. */
  fill?: boolean;
  /** Clip without becoming a scroll container (`overflow: clip`), so a sticky
   *  descendant pins to the scroller outside. Defaults to false. */
  stickyThrough?: boolean;
  /** Host element/component. Defaults to a `div`. */
  as?: React.ElementType;
  /** Forwarded to the rendered element (mirrors Surface/Card/Row). */
  ref?: React.Ref<HTMLElement>;
}

/**
 * The sanctioned clipping primitive — hides overflow WITHOUT scrolling, the
 * `overflow-hidden` sibling of `<Scroll>`. Kept orthogonal: Scroll owns
 * scrollable overflow, Clip owns clipped overflow.
 *
 * Decoration stays in `className` — `rounded-*` / `border` are not banned, so a
 * rounded-clipped media box is `<Clip className="rounded-md border">`.
 *
 * NOT for single-line text truncation (`overflow-hidden text-ellipsis
 * whitespace-nowrap`) — that is `<Text>` inside a line container (the dedicated
 * truncation leaf). Clip is purely the box-level clipping mechanic.
 *
 * Caller `className` composes last.
 */
export function Clip({
  axis = "both",
  fill = false,
  stickyThrough = false,
  as: As = "div",
  ref,
  className,
  children,
  ...rest
}: ClipProps) {
  return (
    <As
      ref={ref}
      className={cn(clipClasses({ axis, fill, stickyThrough }), className)}
      {...rest}
    >
      {children}
    </As>
  );
}
