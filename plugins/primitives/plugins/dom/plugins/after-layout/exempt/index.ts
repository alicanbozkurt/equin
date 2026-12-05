import type { Exemptions } from "@plugins/framework/plugins/tooling/plugins/exempt/core";

export default [
  {
    rule: "resize-observer-safety/no-raw-resize-observer",
    paths: ["web/internal/after-layout.ts"],
    kind: "sanctioned",
    reason:
      "The after-layout phase is triggered by a ResizeObserver delivery — the one point in a frame that runs after style and layout and before paint. It observes no element's size.",
  },
  {
    rule: "mutation-observer-safety/no-raw-mutation-observer",
    paths: ["web/internal/watch-mutations.ts"],
    kind: "sanctioned",
    reason:
      "watchMutations is the one sanctioned home for the idiom: its observer only holds records, and the work runs once per frame in the after-layout phase.",
  },
] satisfies Exemptions;
