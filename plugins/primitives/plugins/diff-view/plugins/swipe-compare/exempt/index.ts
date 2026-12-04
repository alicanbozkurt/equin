import type { Exemptions } from "@plugins/framework/plugins/tooling/plugins/exempt/core";

export default [
  {
    rule: "ui-kit/no-outside-ring",
    paths: [
      "web/internal/swipe-compare.tsx",
      "web/internal/zoomed-compare.tsx",
    ],
    kind: "sanctioned",
    reason:
      "The 2px swipe divider: a line with no inside to ring; the hairline is its contrast edge over both images.",
  },
] satisfies Exemptions;
