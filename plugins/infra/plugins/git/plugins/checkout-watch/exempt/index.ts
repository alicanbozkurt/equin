import type { Exemptions } from "@plugins/framework/plugins/tooling/plugins/exempt/core";

export default [
  {
    rule: "boundaries/no-platform-api",
    paths: ["server/internal/checkout-watch.ts"],
    kind: "debt",
    task: "task-1792338443-riwqev",
    reason: "not yet split into server/ + machine/",
  },
  {
    rule: "repo-walk-safety/no-adhoc-repo-listing",
    paths: ["server/internal/ignored-paths.ts"],
    kind: "sanctioned",
    reason:
      "A live read of ANY checkout (a watched one, a folder the user browses; no pass holds its set), scoped by literal pathspecs to the few paths git's exclude rules matched — never a whole-tree listing.",
  },
] satisfies Exemptions;
