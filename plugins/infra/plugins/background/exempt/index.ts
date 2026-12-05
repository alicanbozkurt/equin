import type { Exemptions } from "@plugins/framework/plugins/tooling/plugins/exempt/core";

export default [
  {
    rule: "surface-parts/no-spacing-in-feature",
    paths: ["plugins/catalog/web/components/background-view.tsx"],
    kind: "debt",
    task: "task-1795999952-4462c1",
    reason:
      "The background entry pane's body is on the pane part (layout flow, rollout batch 4). This file still states its own insets: content inside the Background activity list pane. The rest of the plugin is linted.",
  },
] satisfies Exemptions;
