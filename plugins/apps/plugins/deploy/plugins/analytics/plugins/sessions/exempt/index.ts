import type { Exemptions } from "@plugins/framework/plugins/tooling/plugins/exempt/core";

export default [
  {
    rule: "ui-kit/no-outside-ring",
    paths: ["web/components/journey-bar.tsx"],
    kind: "sanctioned",
    reason:
      "A cut-out, not a mark: the page marker's card-coloured ring separates it from the journey bar it overhangs.",
  },
  {
    rule: "ui-kit/no-outside-ring",
    paths: ["web/components/replay-player.tsx"],
    kind: "sanctioned",
    reason:
      "The replay frame's 1px edge: the stage sizes the frame to leave STAGE_PAD_PX of room on every side and does not clip (measured in the app).",
  },
] satisfies Exemptions;
