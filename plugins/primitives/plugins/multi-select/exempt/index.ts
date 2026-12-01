import type { Exemptions } from "@plugins/framework/plugins/tooling/plugins/exempt/core";

export default [
  {
    rule: "hover-reveal-safety/no-hover-only-reveal",
    paths: ["web/internal/selection-checkbox.tsx"],
    kind: "sanctioned",
    reason:
      "No flaw: the hover reveal is the mouse path only. On touch the box is not rendered at all until selection mode is on (useSelectionBoxShown — entered by a long-press, useTouchSelection), so nothing hidden is ever drawn there; the lint reads class strings and cannot see the render gate.",
  },
] satisfies Exemptions;
