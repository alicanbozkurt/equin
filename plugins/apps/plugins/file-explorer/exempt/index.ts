import type { Exemptions } from "@plugins/framework/plugins/tooling/plugins/exempt/core";

export default [
  {
    rule: "surface-parts/no-spacing-in-feature",
    paths: ["."],
    kind: "debt",
    task: "task-1795999952-4462c1",
    reason:
      "Not migrated to surface parts yet: 5 files state their own insets (padding or margin classes, rail-*, <Inset>). The entry goes when this app is built from parts.",
  },
  {
    rule: "input-mode/no-raw-input-query",
    paths: ["plugins/browser/web/internal/use-viewport-at-most.ts"],
    kind: "debt",
    task: "task-1796054307-5mw4fp",
    reason:
      "The browser splits by the window's width (640 / 900px, from its mockup), not its own pane's box; the entry goes when it reads its own size.",
  },
] satisfies Exemptions;
