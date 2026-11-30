import type { Exemptions } from "@plugins/framework/plugins/tooling/plugins/exempt/core";

export default [
  {
    rule: "hover-reveal-safety/no-hover-only-reveal",
    paths: ["web/internal/row-actions.tsx"],
    kind: "sanctioned",
    reason:
      "The hover reveal here is drawn only off touch: on touch, RowActions folds the cluster into an always-visible ⋯ (useIsTouch), a structural touch path the class-level rule cannot see.",
  },
] satisfies Exemptions;
