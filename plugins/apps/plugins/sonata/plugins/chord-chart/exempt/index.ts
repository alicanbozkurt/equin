import type { Exemptions } from "@plugins/framework/plugins/tooling/plugins/exempt/core";

export default [
  {
    rule: "ui-kit:no-outside-ring-css",
    paths: ["web/components/chord-chart.css"],
    kind: "sanctioned",
    reason:
      "The 2px playhead line has no inside to ring; the hairline is its contrast edge over the chords.",
  },
] satisfies Exemptions;
