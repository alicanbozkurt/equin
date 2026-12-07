import type { Exemptions } from "@plugins/framework/plugins/tooling/plugins/exempt/core";

export default [
  {
    rule: "surface-parts/no-spacing-in-feature",
    paths: ["."],
    kind: "debt",
    task: "task-1795999952-4462c1",
    reason:
      "Not migrated to surface parts yet: 9 files state their own insets (padding or margin classes, rail-*, <Inset>). The entry goes when this app is built from parts.",
  },
  {
    rule: "rail/no-rail-in-feature",
    paths: ["plugins/threads/web/components/mail-toolbar.tsx"],
    kind: "debt",
    task: "task-1796601568-etl7n6",
    reason:
      "A strip in or beside a DataView that must stand on the list's gutter (a custom toolbar, a notice, a strip above the list): DataView hands feature code a raw band, and no surface part pays for it. Goes when DataView pays for its own slots, or when a part places a strip on the text edge without changing its block padding.",
  },
] satisfies Exemptions;
