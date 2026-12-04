import type { Exemptions } from "@plugins/framework/plugins/tooling/plugins/exempt/core";

export default [
  {
    rule: "ui-kit/no-outside-ring",
    paths: ["web/components/viewer-chrome.tsx"],
    kind: "sanctioned",
    reason:
      "Not a ring: a 999px spread dims the minimap outside the marked part, and the Clip around it crops it on purpose.",
  },
] satisfies Exemptions;
