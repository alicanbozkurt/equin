import type { Exemptions } from "@plugins/framework/plugins/tooling/plugins/exempt/core";

export default [
  {
    rule: "imperative-create-table-allowlisted",
    paths: ["machine/internal/upgrade.test.ts"],
    kind: "sanctioned",
    reason:
      "The suite initdb's its own throwaway Postgres cluster in a scratch dir (the upgrade's subject is a whole cluster, which createTestDb's database cannot be) and seeds a search table there: it never touches the app's database, whose schema the allowlist and the orphaned-db-tables check are about.",
  },
] satisfies Exemptions;
