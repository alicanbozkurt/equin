import type { Exemptions } from "@plugins/framework/plugins/tooling/plugins/exempt/core";

export default [
  {
    rule: "e2e-harness/no-request-interception",
    paths: ["e2e/internal/serve.ts"],
    kind: "sanctioned",
    reason:
      "Serves the film renderer's own stand-in origin (stage page, fonts, assets) to a headless page; no app request is intercepted.",
  },
] satisfies Exemptions;
