import type { Exemptions } from "@plugins/framework/plugins/tooling/plugins/exempt/core";

export default [
  {
    rule: "ui-kit:no-outside-ring-css",
    paths: ["web/components/trainer.css"],
    kind: "sanctioned",
    reason:
      "The chord pads' picking ring (2px): the pad row sits in its card's padding and nothing between clips it (measured in the app at 1400 and 390 wide).",
  },
] satisfies Exemptions;
