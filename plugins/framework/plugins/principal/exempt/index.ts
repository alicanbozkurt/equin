import type { Exemptions } from "@plugins/framework/plugins/tooling/plugins/exempt/core";

export default [
  {
    rule: "principal/no-origin-header-read",
    paths: ["core/principal.ts"],
    kind: "sanctioned",
    reason:
      "The principal plugin is where the Origin / Sec-Fetch-* request headers are read, so no handler reads them itself: isBrowserRequest and writeCallerOf (browser vs tool, for main's write gate) are those reads.",
  },
] satisfies Exemptions;
