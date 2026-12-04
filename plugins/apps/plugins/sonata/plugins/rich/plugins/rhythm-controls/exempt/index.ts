import type { Exemptions } from "@plugins/framework/plugins/tooling/plugins/exempt/core";

export default [
  {
    rule: "ui-kit/no-outside-ring",
    paths: ["web/components/hand-block.tsx"],
    kind: "sanctioned",
    reason:
      "A hand's colour chip halo (3px): the section panel's 16px inset holds it; nothing clips it (measured in the app).",
  },
] satisfies Exemptions;
