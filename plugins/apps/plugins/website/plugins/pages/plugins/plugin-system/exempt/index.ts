import type { Exemptions } from "@plugins/framework/plugins/tooling/plugins/exempt/core";

export default [
  {
    rule: "input-mode/no-raw-input-query",
    paths: ["web/internal/scroll.ts"],
    kind: "sanctioned",
    reason:
      "The scroll scene switches between its stylesheet's layouts (plugin-system-zoom.css's 760px breakpoint, and its own beside-the-text layout from 901px) — a page layout of the public site, not a phone test.",
  },
] satisfies Exemptions;
