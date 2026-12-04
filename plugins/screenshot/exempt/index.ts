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
    paths: ["."],
    kind: "debt",
    task: "task-1795999952-4462c1",
    reason:
      "Not migrated to surface parts yet: 4 files state their own insets (padding or margin classes, rail-*, <Inset>). The entry goes when this app is built from parts.",
  },
  {
    rule: "ui-kit/no-outside-ring",
    paths: ["web/components/crop-overlay.tsx"],
    kind: "debt",
    task: "task-1796418639-1cntsz",
    reason:
      "An outside ring not yet checked against what clips it where it is shown (task-1796418639-1cntsz): draw it inside if cut, else sanction it with why nothing clips it.",
  },
] satisfies Exemptions;
