import type { Exemptions } from "@plugins/framework/plugins/tooling/plugins/exempt/core";

export default [
  {
    rule: "surface-parts/no-part-pane-in-feature",
    paths: [
      "exhibits/internal/in-surface-parts.tsx",
      "exhibits/internal/recipe-record-list.tsx",
    ],
    kind: "sanctioned",
    reason:
      "Exhibits of the pane part on a stage with no pane: there is no `PaneChrome` to render it.",
  },
  {
    rule: "surface-parts/no-spacing-in-feature",
    paths: ["."],
    kind: "debt",
    task: "task-1795999952-4462c1",
    reason:
      "Not migrated to surface parts yet: 3 files state their own insets (padding or margin classes, rail-*, <Inset>). The entry goes when this app is built from parts.",
  },
] satisfies Exemptions;
