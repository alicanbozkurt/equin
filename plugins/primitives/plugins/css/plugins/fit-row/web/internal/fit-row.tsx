import { Children, useRef, useState, type ReactNode } from "react";
import { cn } from "@plugins/primitives/plugins/css/plugins/ui-kit/web";
import { Line } from "@plugins/primitives/plugins/css/plugins/line/web";
import {
  clientWidthPx,
  layoutWidthPx,
  useResizeObserver,
} from "@plugins/primitives/plugins/dom/plugins/element-size/web";
import { fitCount } from "./fit-count";

export interface FitRowProps {
  /** The items, in order: each is shown whole or not at all. */
  children: ReactNode;
  /** How many items there are, when more than are rendered (a capped list);
   *  defaults to the rendered count. */
  total?: number;
  /** The count of the items not shown (`hidden` ≥ 1), drawn after the shown ones. */
  more: (hidden: number) => ReactNode;
  /** Gap classes (`gap-xs`, …) and the row's own sizing: a `max-w-*` is the
   *  room it grows into where its parent sizes to content. */
  className?: string;
}

/**
 * A single line that shows as many of its items as fit, then "+N" for the
 * rest — so a row with room shows a second chip rather than a count of one.
 *
 * The room is what the row is given: it is a fill cell (`flex-1 min-w-0`) of
 * its line. Where its parent sizes to its content instead (an `auto` grid
 * track), the row's content is only what it shows and could never grow: give
 * it a `max-width` there, and it fills up to that.
 *
 * Every item stays mounted (one instance each, never a second render to
 * measure): the ones that do not fit are taken out of the flow, invisible and
 * inert, still measured, so the row re-fits as the room or an item resizes.
 * The first item is always shown, clipped if it alone overflows.
 */
export function FitRow({
  children,
  total,
  more,
  className,
}: FitRowProps): ReactNode {
  const items = Children.toArray(children);
  const n = items.length;
  const all = total ?? n;
  const [shown, setShown] = useState(n);
  const k = Math.min(shown, n);
  const hidden = all - k;
  const rowRef = useRef<HTMLElement>(null);
  const itemRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const moreRef = useRef<HTMLSpanElement>(null);

  // Measured once laid out and on every resize of the row, an item or the
  // count — before paint, since the fit decides the layout — and again when
  // the items or the count change; a re-render only when the fit changes. It
  // settles: a shorter count only lets more items in, and more items shown
  // only shorten the count. Every width is a layout width (fractional,
  // untransformed): the same boxes give the same fit in either form.
  useResizeObserver(
    () => {
      const row = rowRef.current;
      return row === null ? null : [row, ...Array.from(row.children)];
    },
    () => {
      const row = rowRef.current;
      if (row === null) return;
      const style = getComputedStyle(row);
      const maxWidth = Number.parseFloat(style.maxWidth);
      const room = clientWidthPx(row);
      const budget = Number.isNaN(maxWidth) ? room : Math.max(room, maxWidth);
      const widths = itemRefs.current
        .slice(0, n)
        .map((el) => (el ? layoutWidthPx(el) : 0));
      const next = fitCount({
        widths,
        total: all,
        gap: Number.parseFloat(style.columnGap) || 0,
        moreWidth: moreRef.current ? layoutWidthPx(moreRef.current) : 0,
        budget,
      });
      setShown((prev) => (prev === next ? prev : next));
    },
    { beforePaint: true, deps: [n, all, hidden] },
  );

  const offstage = "absolute invisible w-max";
  return (
    <Line
      ref={rowRef}
      className={cn("relative min-w-0 flex-1 overflow-hidden", className)}
    >
      {items.map((item, i) => (
        <span
          // Children.toArray keys every item.
          key={(item as { key?: string }).key ?? i}
          ref={(el) => {
            itemRefs.current[i] = el;
          }}
          className={cn("flex shrink-0", i >= k && offstage)}
          inert={i >= k || undefined}
        >
          {item}
        </span>
      ))}
      {/* The count: in the flow while items are hidden; else offstage, at
            its smallest, so the fit knows what one would cost. */}
      <span
        ref={moreRef}
        className={cn("flex shrink-0", hidden === 0 && offstage)}
        inert={hidden === 0 || undefined}
      >
        {more(Math.max(hidden, 1))}
      </span>
    </Line>
  );
}
