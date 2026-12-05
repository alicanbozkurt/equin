import type { Exemptions } from "@plugins/framework/plugins/tooling/plugins/exempt/core";

export default [
  {
    rule: "page-hosts-on-demand",
    paths: ["web/index.ts"],
    kind: "sanctioned",
    reason:
      "Absent from the standalone website's live demo, which falls back to the morph's documented fallback — plain navigation on a cross-app Expand. Whether the site should carry it for visual parity: task-1794361895-zkzb9g.",
  },
  {
    rule: "mutation-observer-safety/no-raw-mutation-observer",
    paths: ["web/internal/morph.ts"],
    kind: "sanctioned",
    reason:
      "Waits for the new app's leaf pane INSIDE a view transition's update callback, where the browser suppresses rendering: no frame runs, so watchMutations' after-layout phase would never come and every morph would wait out its 1.5 s bound. The callback queries [data-pane-id] (no layout read) and disconnects at the first match or the bound.",
  },
] satisfies Exemptions;
