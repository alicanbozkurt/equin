import type { Exemptions } from "@plugins/framework/plugins/tooling/plugins/exempt/core";

export default [
  {
    rule: "no-db-backed-notify",
    paths: ["server/internal/read-audit.ts"],
    kind: "sanctioned",
    reason:
      "deploy.box-access.audit's truth is the box's journal, which no change feed of this backend sees; it is a snapshot value (load: \"snapshot\"), re-read on every mount and Refresh, never pushed or notified. Its Postgres reads (the deployment's server, its pinned host key) only locate the box at read time, so no write to them can leave an answer stale beyond the next read.",
  },
] satisfies Exemptions;
