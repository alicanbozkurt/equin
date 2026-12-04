import type { PluginDefinition } from "@plugins/framework/plugins/web-sdk/core";
import { Reports } from "@plugins/reports/web";
import { railCellFaultSink } from "@plugins/primitives/plugins/css/plugins/ui-kit/web";
import { drain } from "@plugins/primitives/plugins/report-sink/web";
import { ReportSinks } from "@plugins/reports/plugins/collectors/web";
import { collectRailCellFault } from "./internal/rail-cell-fault-collector";
import { RailCellFaultKindView } from "./components/rail-cell-fault-kind-view";

export default {
  description:
    "Rail-cell-fault collector: drains ui-kit's railCellFaultSink into a deduped report whenever an app sidebar's icon rail draws a glyph off its axis — a rail cell whose centre is off the rail's axis, or text written straight into a box holding a cell — naming the element (lineage, source line, owner), plus the Debug → Reports summary view.",
  contributions: [
    ReportSinks.Collector({
      from: "primitives.css.ui-kit",
      collect: drain(railCellFaultSink, collectRailCellFault),
      companion: true,
    }),
    Reports.KindView({
      match: "rail-cell-fault",
      component: RailCellFaultKindView,
    }),
  ],
} satisfies PluginDefinition;
