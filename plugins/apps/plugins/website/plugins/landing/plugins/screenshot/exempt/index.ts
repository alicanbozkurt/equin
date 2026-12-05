import type { Exemptions } from "@plugins/framework/plugins/tooling/plugins/exempt/core";

export default [
  {
    rule: "e2e-harness/no-request-interception",
    paths: ["e2e/home-load.ts"],
    kind: "sanctioned",
    reason:
      "--block <substring> aborts matching requests to measure the home page's load without them, a manual perf what-if the caller asks for by name.",
  },
] satisfies Exemptions;
