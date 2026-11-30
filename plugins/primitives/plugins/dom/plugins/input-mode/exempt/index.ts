import type { Exemptions } from "@plugins/framework/plugins/tooling/plugins/exempt/core";

export default [
  {
    rule: "input-mode/no-raw-input-query",
    paths: ["core/input-mode.ts"],
    kind: "sanctioned",
    reason: "The one place the touch and phone media queries are written.",
  },
] satisfies Exemptions;
