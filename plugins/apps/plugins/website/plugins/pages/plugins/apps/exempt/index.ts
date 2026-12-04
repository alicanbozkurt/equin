import type { Exemptions } from "@plugins/framework/plugins/tooling/plugins/exempt/core";

export default [
  {
    rule: "ui-kit:no-outside-ring-css",
    paths: ["web/components/apps-gallery.css"],
    kind: "sanctioned",
    reason:
      "A deep-linked app card's arrival halo (3px): the grid's gaps and the band's margins hold it; nothing clips it (measured in the app at 1400 and 390 wide).",
  },
] satisfies Exemptions;
