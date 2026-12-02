import type { Exemptions } from "@plugins/framework/plugins/tooling/plugins/exempt/core";

export default [
  {
    rule: "apps-core/no-raw-history-nav",
    paths: ["web/internal/back-claims.ts"],
    kind: "sanctioned",
    reason:
      "No flaw: a Back claim's sentinel is not a navigation. It pushes a duplicate of the CURRENT entry (same URL, same tab/app snapshot, plus a marker), and on a claim's Back rewrites the entry landed on with the screen still shown — so the focused tab's appId and the URL never part. Routing it through navigate() would mint a route change for an entry that must show nothing new.",
  },
] satisfies Exemptions;
