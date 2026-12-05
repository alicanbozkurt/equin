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
    paths: [
      "web/components/exhibit-detail.tsx",
      "web/components/exhibit-stage.tsx",
      "web/components/exhibits-pane.tsx",
    ],
    kind: "debt",
    task: "task-1795999952-4462c1",
    reason:
      "The Exhibits list, viewer and stage panes are on the pane part (layout fill, rollout batch 5). These files still state their own insets: an <Inset> around the viewer's and the stage's loading and missing states, and content inside the viewer (its own two-axis scroller). The rest of the plugin is linted.",
  },
] satisfies Exemptions;
