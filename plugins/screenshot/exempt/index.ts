import type { Exemptions } from "@plugins/framework/plugins/tooling/plugins/exempt/core";

export default [
  {
    rule: "react-compiler:no-silent-skips",
    paths: [
      "web/components/prompt-form.tsx",
      "web/components/screenshot-button.tsx",
    ],
    kind: "debt",
    task: "task-1795087496-4w8ni5",
    reason:
      "Left uncompiled by the React Compiler — prompt-form.tsx: PromptForm (unsupported syntax: Support value blocks (conditional, logical, optional chaining, etc) within a try/catch statement); screenshot-button.tsx: ScreenshotButton (unsupported syntax: Handle TryStatement with a finalizer ('finally') clause).",
  },
  {
    rule: "surface-parts/no-spacing-in-feature",
    paths: [
      "plugins/draw-on-app/web/components/live-draw-overlay.tsx",
      "web/components/prompt-form.tsx",
      "web/components/screenshot-view.tsx",
      "web/components/tools-pane.tsx",
    ],
    kind: "debt",
    task: "task-1795999952-4462c1",
    reason:
      "Content that still states its own insets: the editor's tools pane, prompt form and stage, and the draw-on-app overlay. The Screenshot pane is on the pane part (layout fill, rollout batch 5). The rest of the plugin is linted.",
  },
] satisfies Exemptions;
