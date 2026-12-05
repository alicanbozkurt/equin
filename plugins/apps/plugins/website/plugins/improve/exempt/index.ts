import type { Exemptions } from "@plugins/framework/plugins/tooling/plugins/exempt/core";

export default [
  {
    rule: "e2e-harness/no-request-interception",
    paths: ["e2e/improve-verify.ts"],
    kind: "sanctioned",
    reason:
      "Stubs an external site (github.com), the one outside request the flow makes; no app request is intercepted.",
  },
] satisfies Exemptions;
