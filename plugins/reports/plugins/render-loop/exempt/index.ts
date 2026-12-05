import type { Exemptions } from "@plugins/framework/plugins/tooling/plugins/exempt/core";

export default [
  {
    rule: "mutation-observer-safety/no-raw-mutation-observer",
    paths: ["web/internal/render-loop-detector.ts"],
    kind: "sanctioned",
    reason:
      "The detector counts every record against time and reads no layout: it books each record at delivery (O(1)) and judges each touched signature once per delivery. Held for a frame instead, a hidden tab would keep every record (and every removed node) until shown.",
  },
] satisfies Exemptions;
