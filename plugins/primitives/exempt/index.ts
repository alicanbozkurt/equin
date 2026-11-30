import type { Exemptions } from "@plugins/framework/plugins/tooling/plugins/exempt/core";

export default [
  {
    rule: "surface-parts/no-spacing-in-feature",
    paths: ["."],
    kind: "sanctioned",
    reason:
      "Not feature code: primitives and ui components are where spacing is owned. Surfaces, parts and leaves state the insets feature code may not.",
  },
  {
    rule: "surface-parts:no-spacing-in-feature-css",
    paths: ["."],
    kind: "sanctioned",
    reason:
      "Not feature code: the stylesheets of primitives and ui components are where spacing is owned.",
  },
] satisfies Exemptions;
