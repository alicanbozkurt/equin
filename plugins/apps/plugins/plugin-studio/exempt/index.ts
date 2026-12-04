import type { Exemptions } from "@plugins/framework/plugins/tooling/plugins/exempt/core";

export default [
  {
    rule: "surface-parts/no-spacing-in-feature",
    paths: [
      "plugins/compositions/plugins/release/plugins/release-logs/web/components/release-log-section.tsx",
      "plugins/compositions/web/components/compositions-list.tsx",
      "plugins/compositions/web/components/diff-delta.tsx",
      "plugins/contributions/web/components/contributions-view.tsx",
      "plugins/explorer/web/components/explorer-view.tsx",
      "plugins/graph/web/components/graph-view.tsx",
    ],
    kind: "debt",
    task: "task-1795999952-4462c1",
    reason:
      "A pane's own content still states an inset: the strips above a list (the compositions list's block padding and rail-follow rows, the explorer's stats band, the contributions pane's tab and filter strips), the graph canvas's floating controls, a diff chip and a log section's foot. Every pane is on the pane part but Compare (inset=\"document\": 16px inline, 12px above and under, another inset than the part's); the rest of the app is linted.",
  },
] satisfies Exemptions;
