import type { Exemptions } from "@plugins/framework/plugins/tooling/plugins/exempt/core";

export default [
  {
    rule: "hover-reveal-safety/no-hover-only-reveal",
    paths: ["web/components/list-view.tsx"],
    kind: "debt",
    task: "task-1796053869-8m3ev8",
    reason:
      "A row's selection box shows on hover only, so a finger cannot select. Showing it at rest on touch would put a checkbox over every row's icon on a phone; selection by touch is the DataView phone form's selection mode (P9).",
  },
  {
    rule: "react-compiler:no-silent-skips",
    paths: ["web/components/use-slot-widths.ts"],
    kind: "debt",
    task: "task-1795087496-4w8ni5",
    reason:
      "Left uncompiled by the React Compiler — useSlotWidths (unsupported syntax: Handle ??= operators in AssignmentExpression).",
  },
] satisfies Exemptions;
