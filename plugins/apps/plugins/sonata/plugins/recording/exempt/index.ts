import type { Exemptions } from "@plugins/framework/plugins/tooling/plugins/exempt/core";

export default [
  {
    rule: "e2e-harness/no-request-interception",
    paths: ["e2e/video-sync.ts"],
    kind: "sanctioned",
    reason:
      "Answers the video-refused write itself (recording each refusal) so a run never makes the server re-pick the song's video; a write kept off the deploy, not a faked failure.",
  },
  {
    rule: "e2e-harness/no-request-interception",
    paths: ["e2e/video-persistence.ts"],
    kind: "sanctioned",
    reason:
      "Answers the video-refused write itself so a run never makes the server re-pick the song's video; a write kept off the deploy, not a faked failure.",
  },
] satisfies Exemptions;
