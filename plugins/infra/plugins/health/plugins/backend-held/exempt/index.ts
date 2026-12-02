import type { Exemptions } from "@plugins/framework/plugins/tooling/plugins/exempt/core";

export default [
  {
    rule: "networking/no-page-transport",
    paths: ["web/internal/use-backend-hold.ts"],
    kind: "sanctioned",
    reason:
      "The hold watch asks the page's own gateway, on the page's own host, whether the page's backend is held — page chrome (Core.Root, scope page), never a scoped subtree's server.",
  },
  {
    rule: "endpoints/no-raw-web-fetch",
    paths: ["web/internal/use-backend-hold.ts"],
    kind: "sanctioned",
    reason:
      "The hold watch is the gateway's long wait on the app's path (gateway/held_page.go), not an endpoint of the backend: it is asked exactly while the backend is down, so no endpoint contract or live read can carry it.",
  },
] satisfies Exemptions;
