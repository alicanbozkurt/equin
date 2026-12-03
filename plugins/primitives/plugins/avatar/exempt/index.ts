import type { Exemptions } from "@plugins/framework/plugins/tooling/plugins/exempt/core";

export default [
  {
    rule: "ui-kit/no-outside-ring",
    paths: ["web/components/avatar.tsx"],
    kind: "sanctioned",
    reason:
      "SIZE_MAP's `ring` is the status dot's cut-out in the surface's ground (ring-background), separating the dot from the disc it overhangs: outside the dot by design, never a state mark.",
  },
] satisfies Exemptions;
