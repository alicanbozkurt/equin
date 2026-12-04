import type { Exemptions } from "@plugins/framework/plugins/tooling/plugins/exempt/core";

export default [
  {
    rule: "ui-kit:no-outside-ring-css",
    paths: ["web/components/iceberg.css"],
    kind: "sanctioned",
    reason:
      "The Expand-all pill's hover glow: the pill is fixed 20px from the viewport's corner, where nothing clips it.",
  },
] satisfies Exemptions;
