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

/**
 * A custom sidebar region's root (`SidebarRailRegion`), carrying what the
 * region declared it draws in the rail: `cells` or `none`.
 */
const RAIL_REGION_ATTRIBUTE = "data-rail-region";

/** A list known to hold nothing (see {@link railEmptyProps}). */
const RAIL_EMPTY_ATTRIBUTE = "data-rail-empty";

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
 * The props of an element that says "this list is known to hold nothing":
 * its rows were read and there are none (a DataView's empty list). Drawn as
 * nothing in the rail like any box that is no cell — it only tells
 * {@link useRailAxisGuard} that a `cells` region showing no cell is empty,
 * not one that forgot its rail form. Not for "not known yet" (that is a
 * spinner cell, `Loading`) nor for a failure (the error mark).
 */
export const railEmptyProps = { [RAIL_EMPTY_ATTRIBUTE]: "" } as const;

/**
 * What a custom sidebar region draws in the icon rail, declared by the
 * region (app-shell's `AppShellSidebarComponent.rail`):
 * - `cells` — its own tree, of which only rail cells are drawn (rows,
 *   glyphs, rules, the loading and error marks). A `cells` region that,
 *   in a resting rail, draws something but holds no cell, rule, space or
 *   known-empty list is filed as a `rail-cell-fault` (`no-cell`).
 * - `none` — nothing: the whole region is not drawn in the resting rail,
 *   cells included, and comes back in the peek.
 */
export type SidebarRailRegionForm = "cells" | "none";

/**
 * The box around one custom sidebar region (app-shell renders it around
 * every `AppShellSidebarComponent`): no box of its own (`contents`), it
 * carries the region's declared rail form and its title for the guard.
 */
export function SidebarRailRegion({
  rail,
  title,
  children,
}: {
  rail: SidebarRailRegionForm;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div
      {...{ [RAIL_REGION_ATTRIBUTE]: rail }}
      data-rail-region-title={title}
      className="contents"
    >
      {children}
    </div>
  );
}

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
 * A region declared `rail: "none"` ({@link SidebarRailRegion}) holds nothing,
 * whatever it contains, so it is off as a whole.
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
        // A region with no rail form keeps none of its cells.
        const region = cell.closest(`[${RAIL_REGION_ATTRIBUTE}="none"]`);
        if (region && rail.contains(region)) continue;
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
        attributeFilter: [
          RAIL_CELL_ATTRIBUTE,
          RAIL_SPACE_ATTRIBUTE,
          RAIL_REGION_ATTRIBUTE,
        ],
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
 * A glyph the icon rail drew wrong ({@link useRailAxisGuard}):
 * `off-axis` — a rail cell whose centre is `offPx` off the rail's axis;
 * `outside-cell` — text written straight into a box that holds a cell (the
 * one content outside a cell the rail still draws);
 * `no-cell` — a region declared `rail: "cells"` that draws something but
 * holds no cell, rule, space or known-empty list, so the rail draws none of
 * it: `element` is the region's first element (its own source line),
 * `region` its title.
 * Carried as the element, so the consumer that files it (a plugin that knows
 * the app's lineage, which this primitive must not) reads what it needs.
 */
export type RailCellFault =
  | {
      cause: "off-axis" | "outside-cell";
      element: Element;
      /** How far the cell's centre is off the axis (px); null for `outside-cell`. */
      offPx: number | null;
    }
  | { cause: "no-cell"; element: Element; region: string; offPx: null };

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

/**
 * A region declared `rail: "cells"` that draws something and none of it in
 * the rail. Read from the DOM itself, never from the sort's attributes: both
 * passes read in the same frame, before the sort writes.
 *
 * Settled is not a time: the state a region shows is in the same commit as
 * the region, drawn by the primitives — not known yet is a spinner cell
 * (`Loading`), failed the error mark, an empty list {@link railEmptyProps},
 * rows not read yet a space. So every frame the rail lays out is settled;
 * a region that draws nothing at all (no element: not mounted yet, a lazy
 * body, nothing to show) draws nothing in either form and is not checked.
 *
 * Judged per region, not per piece: one cell, rule, space or empty mark
 * anywhere in it (hidden or not) passes the whole region, so a text-only
 * control beside an empty list is not filed; a region whose body crashed
 * (an error card, no cell) is filed beside the crash report.
 *
 * Compensates for: `rail: "cells"` declares the rail form without proving
 * it — a region can still be built from boxes that are no cell (a
 * hand-written list, a "Loading…" placeholder) and draw nothing in the rail.
 * Only building a region from rail-aware primitives alone would close it,
 * which the shell cannot require of an arbitrary component
 * (task-1796477930-mqwelp).
 */
export function regionWithoutCell(
  rail: HTMLElement,
  filed: WeakSet<Element>,
): RailCellFault | null {
  for (const region of rail.querySelectorAll(
    `[${RAIL_REGION_ATTRIBUTE}="cells"]`,
  )) {
    const first = region.firstElementChild;
    // Filed already: look on, so a second region is not hidden behind it.
    if (first === null || filed.has(first)) continue;
    if (
      region.querySelector(
        `[${RAIL_CELL_ATTRIBUTE}], [${RAIL_SPACE_ATTRIBUTE}], [${RAIL_EMPTY_ATTRIBUTE}]`,
      ) !== null
    )
      continue;
    return {
      cause: "no-cell",
      element: first,
      region: region.getAttribute("data-rail-region-title") ?? "",
      offPx: null,
    };
  }
  return null;
}

/** The first fault of a pass over the rail, or null. */
function findFault(
  rail: HTMLElement,
  filed: WeakSet<Element>,
): RailCellFault | null {
  const box = rail.getBoundingClientRect();
  // Wider than 5rem, the peek is opening (its width animates) or the rail
  // is no rail: nothing to check.
  if (box.width === 0 || box.width >= restWidthPx(rail.ownerDocument))
    return null;
  const empty = regionWithoutCell(rail, filed);
  if (empty !== null) return empty;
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
 * every glyph cell is centred on the rail's axis, that no text is written
 * straight into a box holding a cell, and that every region declared
 * `rail: "cells"` draws one (see `regionWithoutCell`), and files the first fault it finds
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
    const fault = findFault(rail, filed);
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
