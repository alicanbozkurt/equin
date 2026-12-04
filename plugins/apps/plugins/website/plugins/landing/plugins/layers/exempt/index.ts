import type { Exemptions } from "@plugins/framework/plugins/tooling/plugins/exempt/core";

export default [
  {
    rule: "ui-kit:no-outside-ring-css",
    paths: ["web/components/layers-section.css"],
    kind: "debt",
    task: "task-1796418639-1cntsz",
    reason:
      "An outside ring not yet checked against what clips it where it is shown (task-1796418639-1cntsz): draw it inside if cut, else sanction it with why nothing clips it.",
  },
] satisfies Exemptions;
