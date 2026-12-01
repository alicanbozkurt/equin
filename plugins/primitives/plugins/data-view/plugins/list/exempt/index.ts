import type { Exemptions } from "@plugins/framework/plugins/tooling/plugins/exempt/core";

export default [
  {
    rule: "hover-reveal-safety/no-hover-only-reveal",
    paths: ["web/components/list-view.tsx"],
    kind: "sanctioned",
    reason:
      "No flaw: the hover reveal is the mouse path only. On touch the box is not rendered at all until selection mode is on (useSelectionBoxShown — entered by a long-press, useTouchSelection), so nothing hidden is ever drawn there; the lint reads class strings and cannot see the render gate.",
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
