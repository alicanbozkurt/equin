import type { Exemptions } from "@plugins/framework/plugins/tooling/plugins/exempt/core";

export default [
  {
    rule: "ui-kit/no-outside-ring",
    paths: ["web/internal/subgraph.ts"],
    kind: "sanctioned",
    reason:
      "Rings on graph-canvas nodes: the pan/zoom canvas fits the graph with room around each node; a node is only cut at the viewport's edge when the user pans it there, and then its ring and its box are cut together.",
  },
] satisfies Exemptions;
