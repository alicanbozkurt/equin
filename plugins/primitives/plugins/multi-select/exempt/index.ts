import type { Exemptions } from "@plugins/framework/plugins/tooling/plugins/exempt/core";

export default [
  {
    rule: "hover-reveal-safety/no-hover-only-reveal",
    paths: ["web/internal/selection-checkbox.tsx"],
    kind: "sanctioned",
    reason:
      "No flaw: the hover reveal is the mouse path only. On touch the box is never rendered (useSelectionBoxShown: a long-press selects, useTouchSelection, and the row is highlighted), so nothing hidden is ever drawn there; the lint reads class strings and cannot see the render gate.",
  },
] satisfies Exemptions;
