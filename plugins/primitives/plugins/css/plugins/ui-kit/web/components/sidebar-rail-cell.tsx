import * as React from "react";

import { watchMutations } from "@plugins/primitives/plugins/dom/plugins/after-layout/web";
import { useResizeObserver } from "@plugins/primitives/plugins/dom/plugins/element-size/web";
import { defineReportSink } from "@plugins/primitives/plugins/report-sink/core";

/**
 * The icon rail's one glyph box. In a sidebar resting as its rail, ONLY rail
 * cells are drawn (the rules in `theme/app.css`, "THE ICON RAIL'S GEOMETRY"):
 * every glyph is a rail cell — one square of `--sidebar-rail-cell`, its
 * content centred in it — and a box that is no cell, lies in none and holds
 * none is not drawn, so a label, a count or a caption beside the cells needs
 * no opt-out. Every box that holds a cell spans its line and stacks what it
 * holds ({@link useRailForms}), each cell centring itself, so where a cell
 * sits is the rail's, never the row's or the region's.
 *
 * Spread {@link railCellProps} on the element that IS the glyph's pill (a
 * nav row's box, a button) — its hover / active fill is then the cell. For a
 * glyph that has no pill of its own (an avatar, a meter), wrap it in
 * {@link SidebarRailCell}. Outside a rail, the attribute does nothing.
 */
export const RAIL_CELL_ATTRIBUTE = "data-rail-cell";

/** A box holding a rail cell; kept by {@link useRailForms} alone. */
const RAIL_HOLDS_ATTRIBUTE = "data-rail-holds";

/** A box outside every cell, holding none: not drawn in a resting rail. */
const RAIL_OFF_ATTRIBUTE = "data-rail-off";

/** A box laid out in a resting rail but never drawn there. */
const RAIL_SPACE_ATTRIBUTE = "data-rail-space";

/** The props that make an element a rail glyph cell (see {@link RAIL_CELL_ATTRIBUTE}). */
export const railCellProps = { [RAIL_CELL_ATTRIBUTE]: "glyph" } as const;

/**
 * The props of a box laid out in a resting rail but never drawn there: its
 * block size kept (a windowed list's spacer, a page not loaded yet, whose
 * heights place the rows around them), nothing in it painted, an observer on
 * it still answered (a paging sentinel). Anything else that is no cell and
 * holds none is not laid out there at all.
 */
export const railSpaceProps = { [RAIL_SPACE_ATTRIBUTE]: "" } as const;

/**
 * Sorts the boxes of `rail` for the rail's CSS (app.css, "THE ICON RAIL'S
 * GEOMETRY"): `data-rail-holds` on every box between the rail and a cell or
 * a space (a cell inside a cell is its owner's, and makes no holder),
 * `data-rail-off` on every other box outside a cell that keeps no space — the
 * outermost one of a subtree, which hides the rest. The CSS cannot ask "holds
 * a cell" itself: that is an unanchored `:has()`, which
 * `css:no-unanchored-has` refuses (any insertion would restyle the rail).
 *
 * Runs on mount (in the layout effect), then once per frame with changes
 * below the rail, before paint (watchMutations: the pass is the phase's write,
 * so it walks the subtree once a frame, never per delivery —
 * report-1796472395-3arahh). What is not sorted yet is laid out, never hidden: a subtree measuring itself in its
 * own layout effects, before this pass, reads a real layout. The pass walks
 * the holders and their children only (an off box or a cell ends a branch).
 */
export function useRailForms(rail: HTMLElement | null): void {
  React.useLayoutEffect(() => {
    if (rail === null) return;
    const sort = () => {
      const holders = new Set<Element>();
      // A space keeps the boxes around it laid out as a cell does: a
      // windowed list's sizer whose window holds no cell yet must still
      // measure its viewport, or it never draws the rows that would.
      for (const cell of rail.querySelectorAll(
        `[${RAIL_CELL_ATTRIBUTE}], [${RAIL_SPACE_ATTRIBUTE}]`,
      )) {
        // A cell inside a cell is its owner's: no box of the owner's interior
        // becomes a holder.
        const outer = cell.parentElement?.closest(`[${RAIL_CELL_ATTRIBUTE}]`);
        if (outer && rail.contains(outer)) continue;
        for (
          let el = cell.parentElement;
          el !== null && el !== rail && !holders.has(el);
          el = el.parentElement
        )
          holders.add(el);
      }
      const off = new Set<Element>();
      const walk = (box: Element) => {
        for (const el of box.children) {
          if (el.hasAttribute(RAIL_CELL_ATTRIBUTE)) continue;
          if (holders.has(el)) walk(el);
          else if (el.hasAttribute(RAIL_SPACE_ATTRIBUTE)) continue;
          else off.add(el);
        }
      };
      walk(rail);
      const mark = (attribute: string, set: Set<Element>) => {
        for (const el of rail.querySelectorAll(`[${attribute}]`))
          if (!set.has(el)) el.removeAttribute(attribute);
        for (const el of set)
          if (!el.hasAttribute(attribute)) el.setAttribute(attribute, "");
      };
      mark(RAIL_HOLDS_ATTRIBUTE, holders);
      mark(RAIL_OFF_ATTRIBUTE, off);
    };
    sort();
    // Its own two attributes are not watched: a pass never re-runs itself.
    return watchMutations(
      rail,
      {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: [RAIL_CELL_ATTRIBUTE, RAIL_SPACE_ATTRIBUTE],
      },
      () => sort,
    );
  }, [rail]);
}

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
 * `outside-cell` — text written straight into a box that holds a cell (the
 * one content outside a cell the rail still draws).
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

/** Whether `el` holds text of its own (not in a child element). */
function holdsText(el: Element): boolean {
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
  for (const el of rail.querySelectorAll(
    `[${RAIL_CELL_ATTRIBUTE}="glyph"], [${RAIL_HOLDS_ATTRIBUTE}]`,
  )) {
    if (el.getAttribute(RAIL_CELL_ATTRIBUTE) === "glyph") {
      if (offAxis !== null) continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0) continue;
      const off = r.left + r.width / 2 - axis;
      if (Math.abs(off) > AXIS_TOLERANCE_PX)
        offAxis = { cause: "off-axis", element: el, offPx: off };
    } else if (
      el.closest(`[${RAIL_CELL_ATTRIBUTE}]`) === null &&
      holdsText(el) &&
      isDrawn(el, rail)
    ) {
      // Text drawn outside a cell is the cause; a cell it pushed off the
      // axis is its symptom, not a second fault.
      return { cause: "outside-cell", element: el, offPx: null };
    }
  }
  return offAxis;
}

/**
 * Whenever the rail at rest lays out or its content changes, checks that
 * every glyph cell is centred on the rail's axis and that no text is written
 * straight into a box holding a cell, and files the first fault it finds
 * ({@link railCellFaultSink}; one per pass, each element once). The rail draws
 * nothing but cells and every holder stacks what it holds, so a label, a
 * caption, a wrapper shrunk to a cell or two cells side by side cannot move a
 * cell (app.css, "THE ICON RAIL'S GEOMETRY").
 *
 * No flaw: what is left cannot be designed away by the rail. A box's own
 * positioning (absolute offsets, transforms) and grid template are kept,
 * because windowed rows and tables place themselves that way, so a holder or
 * a cell can still be placed off the axis. And a text node is no element: no
 * selector reaches it, so text written straight into a holder is drawn (as a
 * line above or below the cell). A holder's own box (a border, a background)
 * is drawn too and is not checked.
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
    // Content and what shows it: an element added or removed, a class or
    // `hidden` flip (a section folding), new text. Checked once per frame,
    // after layout, where the guard's geometry reads are free.
    return watchMutations(
      rail,
      {
        childList: true,
        subtree: true,
        characterData: true,
        attributes: true,
        attributeFilter: ["class", "hidden", "data-state"],
      },
      () => {
        check();
      },
    );
  }, [rail, atRest, check]);
}
