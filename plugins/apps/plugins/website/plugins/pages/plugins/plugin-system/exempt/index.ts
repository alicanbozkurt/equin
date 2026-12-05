import type { Exemptions } from "@plugins/framework/plugins/tooling/plugins/exempt/core";

export default [
  {
    rule: "input-mode/no-raw-input-query",
    paths: ["web/internal/scroll.ts"],
    kind: "sanctioned",
    reason:
      "The scroll scene switches between its stylesheet's layouts (plugin-system-zoom.css's 760px breakpoint, and its own beside-the-text layout from 901px) — a page layout of the public site, not a phone test.",
  },
  {
    rule: "e2e-harness/no-request-interception",
    paths: ["e2e/late-styles-scroll.ts"],
    kind: "sanctioned",
    reason:
      "Delays every stylesheet 6 s then continues it: the subject is a page mounted before its styles apply (a background update reload), a real load order no forced read can stage.",
  },
] satisfies Exemptions;
