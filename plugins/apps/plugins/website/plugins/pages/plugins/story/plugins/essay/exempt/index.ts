import type { Exemptions } from "@plugins/framework/plugins/tooling/plugins/exempt/core";

export default [
  {
    rule: "ui-kit:no-outside-ring-css",
    paths: ["web/components/story-essay.css"],
    kind: "sanctioned",
    reason:
      "The pulse on the essay's next-step buttons (6px): the step row pads 10px above and 8px below and the buttons sit inside the text column (measured in the app at 1400 and 390 wide).",
  },
] satisfies Exemptions;
