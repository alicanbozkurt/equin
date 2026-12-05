import type { RailCellFault } from "@plugins/primitives/plugins/css/plugins/ui-kit/web";
import { collectMeta } from "@plugins/primitives/plugins/ui-context/web";
import { report } from "@plugins/reports/web";
import type { RailCellFaultPayload } from "@plugins/reports/plugins/rail-cell-fault/core";

// The handler of ui-kit's `railCellFaultSink`, drained through a
// `ReportSinks.Collector` keyed by `primitives.css.ui-kit` (so it ships only
// where ui-kit does). ui-kit must not import `reports` (nor ui-context), so
// its rail check emits the ELEMENT into a module-level sink; this reads it —
// while it is still the live node — into a `kind: "rail-cell-fault"` report.
// The same inversion popover-anchor-lost uses.
export function collectRailCellFault(d: RailCellFault): void {
  const meta = collectMeta(d.element);
  const element = {
    element: meta.element,
    path: meta.path,
    source: meta.source,
    owner: meta.owner,
    selector: meta.selector,
  };
  const message =
    d.cause === "no-cell"
      ? `The sidebar region "${d.region}" declares rail: "cells" but draws no rail cell at rest, so the rail shows nothing of it.`
      : d.cause === "off-axis"
        ? `The rail cell ${element.element} sits ${d.offPx?.toFixed(1) ?? "?"}px off the rail's axis.`
        : `${element.element} is drawn in the rail outside any rail cell.`;
  const data = {
    cause: d.cause,
    element,
    offPx: d.offPx,
    ...(d.cause === "no-cell" ? { region: d.region } : {}),
    message,
  } satisfies RailCellFaultPayload;
  void report({
    kind: "rail-cell-fault",
    source: "client-rail-cell-fault",
    message: `Icon rail: ${message}`,
    url: window.location.href,
    userAgent: navigator.userAgent,
    data,
  });
}
