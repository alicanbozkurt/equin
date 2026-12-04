import type { Exemptions } from "@plugins/framework/plugins/tooling/plugins/exempt/core";

export default [
  {
    rule: "ui-kit:no-outside-ring-css",
    paths: ["web/components/layers-section.css"],
    kind: "sanctioned",
    reason:
      "A featured app's focus ring and the All-apps button's hover glow: both sit inside the applications layer's padding, which no scroller or clip crosses (measured in the app at 1400 and 390 wide). The featured card's ring stays outside because the card's picture covers an inside one.",
  },
] satisfies Exemptions;
