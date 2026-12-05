import type { Exemptions } from "@plugins/framework/plugins/tooling/plugins/exempt/core";

export default [
  {
    rule: "ids:pk-declared",
    paths: ["server/internal/tables.ts"],
    kind: "debt",
    task: "task-1791405297096-jyzsmk",
    reason:
      "Phase-1 baseline of the unified prefixed ids: this table's `id` primary key names no id kind yet. Declare the kind (`defineIdKind`) and key the table with `idColumn` / `idKindField` (or `externalIdColumn` for an id minted elsewhere) in its migration phase, then delete this entry.",
  },
  {
    rule: "boundaries/no-platform-api",
    paths: [
      "server/internal/assemble-archive.ts",
      "server/internal/reconcile-backups.ts",
    ],
    kind: "debt",
    task: "task-1792338443-riwqev",
    reason: "not yet split into server/ + machine/",
  },
  {
    rule: "surface-parts/no-spacing-in-feature",
    paths: ["plugins/runs-arm/web/components/backup-run-sections.tsx"],
    kind: "debt",
    task: "task-1795999952-4462c1",
    reason:
      "The run sections indent their nested lists (pl-md): content inside a card. Both panes are on the pane part; the rest of the app is linted.",
  },
] satisfies Exemptions;
