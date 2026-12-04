import type { Exemptions } from "@plugins/framework/plugins/tooling/plugins/exempt/core";

export default [
  {
    rule: "ui-kit:no-outside-ring-css",
    paths: ["web/components/demo-site-bar.css"],
    kind: "sanctioned",
    reason:
      "The demo bar's Download hover glow (3px): it sits inside the bar's own padding and nothing clips it (measured in the app at 1400 and 390 wide).",
  },
] satisfies Exemptions;
