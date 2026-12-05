import noRoundedWidthInMeasure from "./no-rounded-width-in-measure";
import type { LintContribution } from "@plugins/framework/plugins/tooling/plugins/lint/core";

export default {
  name: "element-size",
  rules: {
    "no-rounded-width-in-measure": noRoundedWidthInMeasure,
  },
  // No file-wide exemption: a read that must stay whole px (one box against
  // its own scroll math, the viewport) carries its own disable and reason.
  closed: ["no-rounded-width-in-measure"],
} satisfies LintContribution;
