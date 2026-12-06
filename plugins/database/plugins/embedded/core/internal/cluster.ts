/**
 * The Postgres clusters a dev host runs, by what losing one costs.
 *
 * - `durable` — crash-safe (fsync, full-page writes): the databases that are
 *   an app's own data — main's and each composition's. The cluster every
 *   host has; a release host has only this one.
 * - `scratch` — crash-unsafe by design (no fsync, no full-page writes,
 *   `wal_level = minimal`): the copies nothing but a re-copy needs — every
 *   worktree's database, the test pool. An OS crash may cost the whole
 *   cluster, and its start wipes it rather than trust it.
 *
 * Why two: the copies wrote ~98% of the durable cluster's WAL, and every
 * `DROP DATABASE` of one forced an immediate checkpoint that made main's next
 * touch of every page a full-page image again (decision D46,
 * `research/2026-12-06-global-worktree-db-cluster-split.md`).
 */
export type DatabaseCluster = "durable" | "scratch";

export const DATABASE_CLUSTERS: readonly DatabaseCluster[] = [
  "durable",
  "scratch",
];
