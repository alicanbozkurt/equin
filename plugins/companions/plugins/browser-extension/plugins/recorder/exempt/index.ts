import type { Exemptions } from "@plugins/framework/plugins/tooling/plugins/exempt/core";

export default [
  {
    rule: "ui-kit:no-outside-ring-css",
    paths: ["web/internal/record.css"],
    kind: "sanctioned",
    reason:
      "The Record button's 3px halo and a saved recording's 0.5px thumbnail edge: each sits in a panel row padded 6px above, 8px below and --pad-row-x beside, more than the ring, and the rows do not clip. Read from the layout: the panel only runs inside the installed extension.",
  },
] satisfies Exemptions;
