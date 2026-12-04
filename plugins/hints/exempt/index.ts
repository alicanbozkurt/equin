import type { Exemptions } from "@plugins/framework/plugins/tooling/plugins/exempt/core";

export default [
  {
    rule: "surface-parts/no-spacing-in-feature",
    paths: ["."],
    kind: "debt",
    task: "task-1795999952-4462c1",
    reason:
      "Not migrated to surface parts yet: 3 files state their own insets (padding or margin classes, rail-*, <Inset>). The entry goes when this app is built from parts.",
  },
  {
    rule: "surface-parts:no-spacing-in-feature-css",
    paths: ["."],
    kind: "debt",
    task: "task-1795999952-4462c1",
    reason:
      "Not migrated to surface parts yet: 1 stylesheet declares padding or margin. The entry goes when this app is built from parts.",
  },
  {
    rule: "ui-kit:no-outside-ring-css",
    paths: ["web/components/hints.css"],
    kind: "sanctioned",
    reason:
      "The spotlight's pulse: the hints stage keeps every ringed box inside the window (task-1796415278-i1kddc), and the ring is drawn over the page in the stage's own layer.",
  },
] satisfies Exemptions;
