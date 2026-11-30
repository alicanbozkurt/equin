import noRawDndKit from "./no-raw-dnd-kit";
import noRawDragSensor from "./no-raw-drag-sensor";
import noScalingTransform from "./no-scaling-transform";
import type { LintContribution } from "@plugins/framework/plugins/tooling/plugins/lint/core";

export default {
  name: "sortable-list",
  rules: {
    "no-raw-dnd-kit": noRawDndKit,
    "no-raw-drag-sensor": noRawDragSensor,
    "no-scaling-transform": noScalingTransform,
  },
} satisfies LintContribution;
