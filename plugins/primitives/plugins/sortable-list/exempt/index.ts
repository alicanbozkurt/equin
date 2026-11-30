import type { Exemptions } from "@plugins/framework/plugins/tooling/plugins/exempt/core";

export default [
  {
    rule: "sortable-list/no-raw-dnd-kit",
    paths: ["web"],
    kind: "sanctioned",
    reason: "This primitive is the sanctioned wrapper.",
  },
  {
    rule: "sortable-list/no-raw-drag-sensor",
    paths: ["web/internal/drag-sensors.ts"],
    kind: "sanctioned",
    reason: "useDragSensors is the one drag-sensor set.",
  },
] satisfies Exemptions;
