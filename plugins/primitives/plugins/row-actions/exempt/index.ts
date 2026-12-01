import type { Exemptions } from "@plugins/framework/plugins/tooling/plugins/exempt/core";

export default [
  {
    rule: "hover-reveal-safety/no-hover-only-reveal",
    paths: ["web/internal/row-actions.tsx"],
    kind: "sanctioned",
    reason:
      "The hover reveal here is drawn only off touch: on touch, RowActions draws no hover cluster at all (useIsTouch) — its row's long-press opens the actions as a menu, or the selection bar draws them — a structural touch path the class-level rule cannot see.",
  },
] satisfies Exemptions;
