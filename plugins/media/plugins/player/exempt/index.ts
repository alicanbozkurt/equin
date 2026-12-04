import type { Exemptions } from "@plugins/framework/plugins/tooling/plugins/exempt/core";

export default [
  {
    rule: "react-compiler:no-silent-skips",
    paths: ["web/components/media-player.tsx"],
    kind: "debt",
    task: "task-1795087496-4w8ni5",
    reason:
      "Left uncompiled by the React Compiler — LiveMediaPlayer (unsupported syntax: Handle TryStatement without a catch clause).",
  },
  {
    rule: "surface-parts/no-spacing-in-feature",
    paths: ["."],
    kind: "debt",
    task: "task-1795999952-4462c1",
    reason:
      "Not migrated to surface parts yet: 1 file states its own insets (padding or margin classes, rail-*, <Inset>). The entry goes when this app is built from parts.",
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
    paths: ["web/internal/media-player.css"],
    kind: "sanctioned",
    reason:
      "The badge's ring is a cut-out in the popover colour separating it from the button it overhangs; the dial needle's focus ring has room above it inside the dial (task-1796415288-bnt37m moved the needle 2px down for it).",
  },
] satisfies Exemptions;
