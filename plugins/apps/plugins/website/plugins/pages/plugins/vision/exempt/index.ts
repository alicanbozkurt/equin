import type { Exemptions } from "@plugins/framework/plugins/tooling/plugins/exempt/core";

export default [
  {
    rule: "e2e-harness/no-request-interception",
    paths: ["e2e/late-styles-scroll.ts"],
    kind: "sanctioned",
    reason:
      "Delays every stylesheet 6 s then continues it: the subject is a page mounted before its styles apply (a background update reload), a real load order no forced read can stage.",
  },
] satisfies Exemptions;
