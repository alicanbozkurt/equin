import type { Exemptions } from "@plugins/framework/plugins/tooling/plugins/exempt/core";

export default [
  {
    rule: "boundaries/no-platform-api",
    paths: [
      "server/internal/checkout-root.ts",
      "server/internal/commit-values.ts",
      "server/internal/contained-path.ts",
      "server/internal/checkout-raw.ts",
      "server/internal/resolve-worktree-path.ts",
    ],
    kind: "debt",
    task: "task-1792338443-riwqev",
    reason: "not yet split into server/ + machine/",
  },
  {
    rule: "surface-parts/no-spacing-in-feature",
    paths: [
      "plugins/commit-detail/web/components/commit-diff-view.tsx",
      "plugins/commit-detail/web/components/commit-message.tsx",
      "plugins/file-resolve/web/internal/file-disambiguation.tsx",
    ],
    kind: "debt",
    task: "task-1795999952-4462c1",
    reason:
      "Content that still states its own insets: the commit pane's message block and diff rows, and the file disambiguation list. The commit pane is on the pane part (layout fill, rollout batch 5). The rest of the plugin is linted.",
  },
  {
    rule: "rail/no-rail-in-feature",
    paths: ["plugins/commit-detail/web/components/commit-diff-view.tsx"],
    kind: "debt",
    task: "task-1796601568-etl7n6",
    reason:
      "A strip in or beside a DataView that must stand on the list's gutter (a custom toolbar, a notice, a strip above the list): DataView hands feature code a raw band, and no surface part pays for it. Goes when DataView pays for its own slots, or when a part places a strip on the text edge without changing its block padding.",
  },
] satisfies Exemptions;
