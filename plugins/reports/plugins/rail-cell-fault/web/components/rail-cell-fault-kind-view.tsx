import type { Report } from "@plugins/reports/core";
import { Inline } from "@plugins/primitives/plugins/css/plugins/inline/web";
import { Badge } from "@plugins/primitives/plugins/css/plugins/badge/web";
import {
  RailCellFaultPayloadSchema,
  type RailCellFaultPayload,
} from "@plugins/reports/plugins/rail-cell-fault/core";

// One-line Debug → Reports summary: why, and which element. Keyed on the
// cause union, so a new cause cannot ship unlabelled.
const LABEL: Record<RailCellFaultPayload["cause"], string> = {
  "off-axis": "off axis",
  "outside-cell": "text in a holder",
  "no-cell": "region draws no cell",
};

export function RailCellFaultKindView({ report }: { report: Report }) {
  const parsed = RailCellFaultPayloadSchema.safeParse(report.data);
  if (!parsed.success) return <>{report.message}</>;
  const d = parsed.data;
  return (
    <Inline gap="xs">
      <Badge variant="attention" mono>
        {LABEL[d.cause]}
      </Badge>
      <span className="truncate" title={d.element.path}>
        {d.region !== undefined ? `${d.region} — ` : ""}
        {d.element.element}
      </span>
    </Inline>
  );
}
