import type { Exemptions } from "@plugins/framework/plugins/tooling/plugins/exempt/core";

export default [
  {
    rule: "ui-kit/no-outside-ring",
    paths: ["web/components/play-button.tsx"],
    kind: "sanctioned",
    reason:
      "The play disc's ring while playing: the transport capsule does not clip it and the disc sits clear of every edge, in the player and in the song peek (measured in the app).",
  },
] satisfies Exemptions;
