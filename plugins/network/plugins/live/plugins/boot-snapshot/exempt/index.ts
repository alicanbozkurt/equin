import type { Exemptions } from "@plugins/framework/plugins/tooling/plugins/exempt/core";

export default [
  {
    rule: "networking/no-page-transport",
    paths: ["web/internal/boot.ts"],
    kind: "sanctioned",
    reason:
      "Boot belongs to the page: the boot snapshot hydrates the page's own pipeline from the page's own server, before any subtree exists.",
  },
  {
    rule: "endpoints/no-raw-web-fetch",
    paths: ["web/internal/boot.ts"],
    kind: "sanctioned",
    reason:
      "The boot snapshot is a substrate read of live itself — it seeds the live-state cache before first paint, so it cannot be a useLive read. It is the page transport's raw fetch kept on the contract (sendEndpointRequest + readEndpointResponse decode bootSnapshot's own codec).",
  },
  {
    rule: "e2e-harness/no-request-interception",
    paths: ["e2e/boot-stall.ts"],
    kind: "sanctioned",
    reason:
      "Answers the boot snapshot 503: the subject is how boot handles a really failed snapshot (the failed screen naming the task and status), before any live read exists to force.",
  },
] satisfies Exemptions;
