import type { Exemptions } from "@plugins/framework/plugins/tooling/plugins/exempt/core";

export default [
  {
    rule: "viewport-insets/no-raw-viewport-inset",
    paths: ["web/internal/keyboard-inset.ts"],
    kind: "sanctioned",
    reason: "The one place visualViewport is read.",
  },
] satisfies Exemptions;
