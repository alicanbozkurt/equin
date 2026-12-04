import type { Exemptions } from "@plugins/framework/plugins/tooling/plugins/exempt/core";

export default [
  {
    rule: "ui-kit/no-outside-ring",
    paths: ["web/components/progress-bar.tsx"],
    kind: "sanctioned",
    reason:
      "The playhead knob's glow: no ancestor of the rail clips, at either end of the song, in the player and in the song peek (measured in the app).",
  },
] satisfies Exemptions;
