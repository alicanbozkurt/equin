import type { Exemptions } from "@plugins/framework/plugins/tooling/plugins/exempt/core";

export default [
  {
    rule: "ui-kit/no-outside-ring",
    paths: ["web/internal/styles.ts"],
    kind: "sanctioned",
    reason:
      "The Claude window picture's hairline edges and its fields' focus halos: the frame sits in the page column, the cards in the grid's gaps, the halos in padded toolbars, menus and sidebar rows (measured in the app).",
  },
] satisfies Exemptions;
