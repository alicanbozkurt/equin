import type { Exemptions } from "@plugins/framework/plugins/tooling/plugins/exempt/core";

export default [
  {
    rule: "ui-kit/no-outside-ring",
    paths: ["web/components/track-mixer-panel.tsx"],
    kind: "sanctioned",
    reason:
      "A track's colour dot halo (3px): the section panel's 16px inset holds it; nothing clips it (measured in the app).",
  },
] satisfies Exemptions;
