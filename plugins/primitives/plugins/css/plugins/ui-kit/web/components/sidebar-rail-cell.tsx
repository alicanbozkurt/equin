import * as React from "react";

import { useResizeObserver } from "@plugins/primitives/plugins/dom/plugins/element-size/web";
import { defineReportSink } from "@plugins/primitives/plugins/report-sink/core";

/**
 * The icon rail's one glyph box. In a sidebar resting as its rail, every
 * glyph is a rail cell: one square of `--sidebar-rail-cell` centred in its
 * line, its content centred in it, in a rail where no box has an inline inset
 * (the rules in `theme/app.css`, "THE ICON RAIL'S GEOMETRY"). Where a glyph sits in the rail is therefore the rail's,
 * never the row's or the region's: no box in the rail has an inline inset, so
 * no class moves a cell off the axis; a glyph drawn off it is filed as a
 * report ({@link useRailAxisGuard}).
 *
 * Spread {@link railCellProps} on the element that IS the glyph's pill (a
 * nav row's box, a button) — its hover / active fill is then the cell. For a
 * glyph that has no pill of its own (an avatar, a meter), wrap it in
 * {@link SidebarRailCell}. Outside a rail, the attribute does nothing.
 */
const RAIL_CELL_ATTRIBUTE = "data-rail-cell";

/** The props that make an element a rail glyph cell (see {@link RAIL_CELL_ATTRIBUTE}). */
export const railCellProps = { [RAIL_CELL_ATTRIBUTE]: "glyph" } as const;

/**
 * A rail cell around a glyph with no pill of its own (an avatar, a meter):
 * no box at all in the full sidebar (`contents`), the centred square in the
 * rail.
 */
export function SidebarRailCell({
  children,
  ...props
}: Omit<React.ComponentProps<"span">, "className" | "style">) {
  return (
    <span {...props} {...railCellProps} className="contents">
      {children}
    </span>
  );
}

/**
 * The hairline between two groups of a rail (a section's heading in the full
 * sidebar): not drawn in the full sidebar, a cell-wide rule in the rail.
 */
export function SidebarRailRule() {
  return (
    <div
      aria-hidden
      {...{ [RAIL_CELL_ATTRIBUTE]: "rule" }}
      className="hidden"
    />
  );
}

/** How far a cell's centre may sit from the rail's axis (sub-pixel rounding). */
const AXIS_TOLERANCE_PX = 0.75;

/**
 * A glyph the icon rail drew off its axis ({@link useRailAxisGuard}):
 * `off-axis` — a rail cell whose centre is `offPx` off the rail's axis;
 * `outside-cell` — a glyph, image or text drawn in the rail outside any cell.
 * Carried as the element, so the consumer that files it (a plugin that knows
 * the app's lineage, which this primitive must not) reads what it needs.
 */
export interface RailCellFault {
  cause: "off-axis" | "outside-cell";
  element: Element;
  /** How far the cell's centre is off the axis (px); null for `outside-cell`. */
  offPx: number | null;
}

/**
 * Where a rail glyph off the axis goes. `reports/rail-cell-fault` registers
 * the mapping to a filed report; with nothing registered `emit` only holds a
 * bounded backlog.
 */
export const railCellFaultSink = defineReportSink<RailCellFault>(
  "primitives/plugins/css/plugins/ui-kit:railCellFaultSink",
);

/** Whether `el` draws something of its own: a glyph, an image, or text. */
function paintsContent(el: Element): boolean {
  if (el instanceof SVGSVGElement || el instanceof HTMLImageElement)
    return true;
  for (const node of el.childNodes) {
    if (node.nodeType === Node.TEXT_NODE && node.textContent?.trim())
      return true;
  }
  return false;
}

/**
 * Drawn on screen: a box bigger than the `sr-only` pixel, visible, and not
 * faded out by itself or a box up to the rail (a hover reveal at rest).
 */
function isDrawn(el: Element, rail: Element): boolean {
  const r = el.getBoundingClientRect();
  if (r.width <= 1 || r.height <= 1) return false;
  if (getComputedStyle(el).visibility !== "visible") return false;
  for (
    let cur: Element | null = el;
    cur && cur !== rail;
    cur = cur.parentElement
  ) {
    if (getComputedStyle(cur).opacity === "0") return false;
  }
  return true;
}

/** The width under which the rail is at rest: the `rail:` variant's 5rem. */
function restWidthPx(doc: Document): number {
  return 5 * parseFloat(getComputedStyle(doc.documentElement).fontSize);
}

/** The first fault of a pass over the rail, or null. */
function findFault(rail: HTMLElement): RailCellFault | null {
  const box = rail.getBoundingClientRect();
  // Wider than 5rem, the peek is opening (its width animates) or the rail
  // is no rail: nothing to check.
  if (box.width === 0 || box.width >= restWidthPx(rail.ownerDocument))
    return null;
  const axis = box.left + rail.clientLeft + rail.clientWidth / 2;
  let offAxis: RailCellFault | null = null;
  for (const el of rail.querySelectorAll("*")) {
    const cell = el.closest(`[${RAIL_CELL_ATTRIBUTE}]`);
    if (cell === el) {
      if (offAxis !== null) continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0) continue;
      const off = r.left + r.width / 2 - axis;
      if (Math.abs(off) > AXIS_TOLERANCE_PX)
        offAxis = { cause: "off-axis", element: el, offPx: off };
    } else if (cell === null && paintsContent(el) && isDrawn(el, rail)) {
      // What is drawn outside a cell is the cause; a cell it pushed off the
      // axis is its symptom, not a second fault.
      return { cause: "outside-cell", element: el, offPx: null };
    }
  }
  return offAxis;
}

/**
 * Whenever the rail at rest lays out or its content changes, checks that
 * every rail cell is centred on the rail's axis and that nothing is drawn
 * outside a cell, and files the first fault it finds
 * ({@link railCellFaultSink}; one per pass, each element once). The CSS
 * leaves no inset that moves a cell (app.css, "THE ICON RAIL'S GEOMETRY");
 * what it cannot forbid is layout around a cell — a visible box beside it, a
 * wrapper shrunk to it at the start of its line, two cells on one line, a
 * glyph that is no cell.
 *
 * Compensates for: the rail form is opt-out per element — content that is no
 * glyph is drawn in the rail unless its author writes `rail:hidden`
 * (task-1796407284-lk2lty). The CSS form of "only cells draw" needs an
 * unanchored `:has()`, which `css:no-unanchored-has` refuses.
 */
export function useRailAxisGuard(
  rail: HTMLElement | null,
  atRest: boolean,
): void {
  // Each element is filed once: a rail re-checks on every change.
  const [filed] = React.useState(() => new WeakSet<Element>());
  const check = React.useCallback(() => {
    if (rail === null || !atRest) return;
    const fault = findFault(rail);
    if (fault === null || filed.has(fault.element)) return;
    filed.add(fault.element);
    railCellFaultSink.emit(fault);
  }, [rail, atRest, filed]);
  useResizeObserver(() => rail, check, { deps: [rail, atRest] });
  React.useEffect(() => {
    if (rail === null || !atRest) return;
    let frame = 0;
    const mutations = new MutationObserver(() => {
      if (frame === 0)
        frame = requestAnimationFrame(() => {
          frame = 0;
          check();
        });
    });
    // Content and what shows it: an element added or removed, a class or
    // `hidden` flip (a section folding, a `rail:hidden` state), new text.
    mutations.observe(rail, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ["class", "hidden", "data-state"],
    });
    return () => {
      mutations.disconnect();
      if (frame !== 0) cancelAnimationFrame(frame);
    };
  }, [rail, atRest, check]);
}
