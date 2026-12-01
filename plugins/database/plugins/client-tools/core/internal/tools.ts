/**
 * Every tool the `@equin/pg-client-<platform>` packages ship, built in
 * github.com/equinai/pg-client-embedded from the same Postgres release as the
 * embedded server. The one list: the tool type, the release bundle's vendored
 * copy and the no-path-pg-client lint all read it.
 *
 * Closed on purpose: a tool that is not vendored has no spelling, so it cannot
 * quietly fall through to the PATH.
 *
 * - dump / restore (forks, backups): pg_dump, pg_restore, pg_dumpall, psql
 * - major upgrade: pg_upgrade, plus what it runs from each cluster's bin dir
 *   beside the server package's postgres / pg_ctl / initdb — pg_controldata
 *   and pg_resetwal (old and new major), vacuumdb (new major). The list is
 *   check_bin_dir() in PostgreSQL's src/bin/pg_upgrade/exec.c (18 and 19).
 */
export const PG_CLIENT_TOOLS = [
  "pg_dump",
  "pg_restore",
  "pg_dumpall",
  "psql",
  "pg_upgrade",
  "pg_controldata",
  "pg_resetwal",
  "vacuumdb",
] as const;

export type PgClientTool = (typeof PG_CLIENT_TOOLS)[number];
