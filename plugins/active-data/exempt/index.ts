import type { Exemptions } from "@plugins/framework/plugins/tooling/plugins/exempt/core";

export default [
  {
    rule: "check-thread-safety/no-blocking-check-work",
    paths: ["check/index.ts"],
    kind: "debt",
    task: "task-1793375830-dv7cez",
    reason:
      "Per-file synchronous work on the shared check thread (a blocking fs/process call made per item, or a direct maskSource / createSourceFile) that predates the rule; move it onto ctx.repo() / fs/promises and checks/core's maskedSource / parsedTsSource.",
  },
  {
    rule: "react-compiler:no-silent-skips",
    paths: ["web/internal/code-chain.tsx"],
    kind: "debt",
    task: "task-1795087496-4w8ni5",
    reason:
      "Left uncompiled by the React Compiler — CodeCandidateLevel (calls a hook carried as a value).",
  },
  {
    rule: "surface-parts/no-spacing-in-feature",
    paths: [
      "plugins/go/web/components/go-block.tsx",
      "plugins/go/web/components/go-cap.tsx",
      "plugins/go/web/components/go-echo.tsx",
      "plugins/go/web/components/go-table.tsx",
      "plugins/go/web/components/picked-box.tsx",
      "plugins/task/web/components/task-card.tsx",
    ],
    kind: "debt",
    task: "task-1795999952-4462c1",
    reason:
      "Content that still states its own insets: the go block's chips, table and picked box, and the task card. The plugin side pane is on the pane part (layout fill, rollout batch 5); the plugin detail it hosts is plugin-meta/plugin-view's. The rest of the plugin is linted.",
  },
] satisfies Exemptions;
