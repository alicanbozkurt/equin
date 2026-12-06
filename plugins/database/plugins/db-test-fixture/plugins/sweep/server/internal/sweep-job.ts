import { wallNow } from "@plugins/packages/plugins/deadline/core";
import { z } from "zod";
import { defineJob } from "@plugins/infra/plugins/jobs/server";
import {
  listDatabases,
  dropDatabase,
  countActiveConnections,
  inspectDatabase,
  distinctClusters,
  type DatabaseState,
} from "@plugins/database/plugins/admin/server";
import type { DatabaseCluster } from "@plugins/database/plugins/embedded/core";
import type { LeakedTestDbPayload } from "../../core";
import {
  parseTestDbName,
  parseTestPoolDbName,
  parseTestPoolRecord,
  TEST_DB_TTL_MS,
  TEST_POOL_IDLE_TTL_MS,
} from "@plugins/database/plugins/db-test-fixture/core";
import { tryLeaseTestPoolDb } from "@plugins/database/plugins/db-test-fixture/server";
import { queryRows } from "@plugins/database/plugins/sql-rows/core";
import { getAdminPool } from "@plugins/database/plugins/admin/server";
import { recordReport } from "@plugins/reports/plugins/engine/server";

/**
 * Reclaims throwaway test databases whose test process died before its
 * `afterAll` could drop them.
 *
 * This is the backstop half of the fixture's lifetime. `createTestDb`'s `drop()`
 * is what runs on the normal path; it cannot run at all when the run is killed,
 * and before this job existed nothing else ever did — five killed runs over two
 * weeks in August 2026 left seven databases on the shared cluster, still there a
 * month later, invisible to every cleanup surface on the host because their
 * names told nobody what they were.
 *
 * TWO independent conditions, and a candidate needs both:
 *
 *   1. The name parses as one this fixture minted (`__testdb`). Nothing else
 *      mints that suffix, so this can never match a real namespace — and a
 *      suffixed name that does NOT parse throws rather than being skipped, since
 *      it means the grammar has torn.
 *   2. It is past its TTL *and* has no active connections. Either alone is
 *      unsafe: a fresh mint is briefly connection-less between `ensureDatabase`
 *      and the pool opening, and a suite paused under a debugger is old but very
 *      much alive.
 *
 * EVERY DROP FILES A REPORT. A sweep that deletes quietly is indistinguishable
 * from data going missing, and the facts worth keeping (which suite, which pid)
 * live in the name, which the drop destroys — so the report is both the receipt
 * and the only surviving evidence. Deduped per suite, so a burst collapses onto
 * one row whose count grows.
 *
 * Main-runtime only (no `perWorktree`) and `singleton` — databases are a global
 * cluster resource, so one sweep covers every worktree, exactly as
 * `database.fork-temp-sweep` does for `__forking` temps.
 */
export const testDbSweepJob = defineJob({
  name: "database.test-db-sweep",
  description:
    "Drops throwaway test databases left behind by killed test runs, filing a report for each one dropped, and test-pool members nobody leased for 24 h.",
  // instant: a catalog query plus a `DROP DATABASE` per orphan — no subprocess,
  // no dump/restore.
  hold: "instant",
  input: z.object({}),
  event: z.never(),
  dedup: "singleton",
  schedule: { cron: "23 * * * *" },
  async run() {
    const now = wallNow("retention");
    // Each cluster has its own test pool (and may hold an older checkout's
    // throwaways): one pass per cluster this host really has.
    for (const cluster of await distinctClusters()) {
      await sweepCluster(cluster, now);
    }
  },
});

async function sweepCluster(
  cluster: DatabaseCluster,
  now: number,
): Promise<void> {
  await reclaimIdlePoolMembers(cluster, now);
  for (const name of await listDatabases(cluster)) {
    const minted = parseTestDbName(name);
    if (minted === null) continue;
    const ageMs = now - minted.mintedAt;
    if (ageMs < TEST_DB_TTL_MS) continue;
    if ((await countActiveConnections(cluster, name)) !== 0) continue;

    // Measured BEFORE the drop — afterwards there is nothing left to measure,
    // and "how much was this costing" is half of why anyone reads the report.
    const found = await foundState(cluster, name);
    // Dropped since the listing (its own run's late `afterAll`): nothing to
    // reclaim, nothing to report.
    if (found === "absent") continue;
    await dropDatabase({
      cluster,
      unserved: name,
      reason:
        found.state === "half-dropped"
          ? "a killed test run's half-dropped database: finishing its interrupted drop"
          : "a killed test run's throwaway database: no backend boots on it",
    });
    await recordReport({
      kind: "test-database-leaked",
      source: "server-caught",
      message:
        found.state === "half-dropped"
          ? `A ${minted.prefix} run was killed while dropping database ${name}; the sweep finished the drop`
          : `A killed ${minted.prefix} run left database ${name} on the cluster`,
      data: { name, ...minted, ageMs, ...found },
    });
  }
}

type Found =
  | Pick<Extract<LeakedTestDbPayload, { state: "leaked" }>, "state" | "bytes">
  | Pick<
      Extract<LeakedTestDbPayload, { state: "half-dropped" }>,
      "state" | "filesLeft"
    >;

/**
 * What the sweep is reclaiming, from the catalog's state and the files on
 * disk, read together. A half-dropped database (an interrupted `DROP
 * DATABASE`: the run was killed in its own `afterAll`) may have lost any or
 * all of its files — `pg_database_size` answers NULL once the directory is
 * gone, which killed every sweep from 2026-12-02 05:23 UTC on
 * (report-1796188980-9eyvcc). A READY database with no directory is read once
 * more (a drop may have started between the row and the size); still ready, it
 * is not a sweep case but a cluster that lost files, and it throws.
 */
async function foundState(
  cluster: DatabaseCluster,
  name: string,
): Promise<Found | "absent"> {
  for (let read = 0; ; read++) {
    const db = await inspectDatabase(cluster, name);
    if (db.state === "absent") return "absent";
    if (db.state === "half-dropped") {
      return {
        state: db.state,
        filesLeft:
          db.size.kind === "measured"
            ? { kind: "measured", bytes: db.size.bytes }
            : { kind: "none" },
      };
    }
    if (db.size.kind === "measured") {
      return { state: "leaked", bytes: db.size.bytes };
    }
    if (read > 0) {
      throw new Error(
        `[db-test-fixture] database ${name} is valid in pg_database but has no files on disk — not an interrupted drop (datconnlimit is not -2); the cluster lost its directory`,
      );
    }
  }
}

/**
 * Drops test-pool members nobody leased for `TEST_POOL_IDLE_TTL_MS`: built for
 * a migration set no checkout runs any more, or grown for a burst of parallel
 * suites that ended. Taken under the member's lease, so no suite can be
 * leasing it meanwhile. No report: an idle member is the pool shrinking, not a
 * leak.
 *
 * A half-dropped member (a run killed inside the fixture's recreate drop)
 * refuses every connection, so every lease of it would fail: it is dropped at
 * once, under its lease, however recently it was leased — the lease is what
 * tells it from a drop still running (that holder keeps the lease).
 */
async function reclaimIdlePoolMembers(
  cluster: DatabaseCluster,
  now: number,
): Promise<void> {
  const members = await queryRows(await getAdminPool(cluster), {
    sql: `SELECT datname::text AS name, shobj_description(oid, 'pg_database') AS comment, datconnlimit = -2 AS invalid FROM pg_database`,
    row: z.object({
      name: z.string(),
      comment: z.string().nullable(),
      invalid: z.boolean(),
    }),
  });
  const stateOf = (invalid: boolean): DatabaseState =>
    invalid ? "half-dropped" : "ready";
  const reclaimable = (state: DatabaseState, comment: string | null) =>
    state === "half-dropped" ||
    now - (parseTestPoolRecord(comment)?.leasedAt ?? 0) >=
      TEST_POOL_IDLE_TTL_MS;
  for (const { name, comment, invalid } of members) {
    if (parseTestPoolDbName(name) === null) continue;
    if (!reclaimable(stateOf(invalid), comment)) continue;
    // A member with no record yet is being built by its first lease: the
    // lease below refuses it, or (a killed first lease) it is dropped.
    const lease = await tryLeaseTestPoolDb(cluster, name);
    if (lease === null) continue;
    try {
      // Read under the lease: a suite may have leased and released it since
      // the listing, and an interrupted drop marks it half-dropped.
      const [current] = await queryRows(await getAdminPool(cluster), {
        sql: `SELECT shobj_description(oid, 'pg_database') AS comment, datconnlimit = -2 AS invalid FROM pg_database WHERE datname = $1`,
        params: [name],
        row: z.object({ comment: z.string().nullable(), invalid: z.boolean() }),
      });
      if (current === undefined) continue;
      const state = stateOf(current.invalid);
      if (!reclaimable(state, current.comment)) continue;
      await dropDatabase({
        cluster,
        unserved: name,
        reason:
          state === "half-dropped"
            ? "a half-dropped test-pool member: finishing its interrupted drop"
            : "a test-pool member nobody leased for a day: no backend boots on it",
      });
    } finally {
      await lease.release();
    }
  }
}
