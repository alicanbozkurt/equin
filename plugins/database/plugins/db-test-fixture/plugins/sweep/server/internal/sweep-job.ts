import { wallNow } from "@plugins/packages/plugins/deadline/core";
import { z } from "zod";
import { defineJob } from "@plugins/infra/plugins/jobs/server";
import {
  listDatabases,
  dropDatabase,
  countActiveConnections,
  databaseSizeBytes,
} from "@plugins/database/plugins/admin/server";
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
    await reclaimIdlePoolMembers(now);
    for (const name of await listDatabases()) {
      const minted = parseTestDbName(name);
      if (minted === null) continue;
      const ageMs = now - minted.mintedAt;
      if (ageMs < TEST_DB_TTL_MS) continue;
      if ((await countActiveConnections(name)) !== 0) continue;

      // Measured BEFORE the drop — afterwards there is nothing left to measure,
      // and "how much was this costing" is half of why anyone reads the report.
      const bytes = await databaseSizeBytes(name);
      await dropDatabase({
        unserved: name,
        reason:
          "a killed test run's throwaway database: no backend boots on it",
      });
      await recordReport({
        kind: "test-database-leaked",
        source: "server-caught",
        message: `A killed ${minted.prefix} run left database ${name} on the cluster`,
        data: { name, ...minted, ageMs, bytes },
      });
    }
  },
});

/**
 * Drops test-pool members nobody leased for `TEST_POOL_IDLE_TTL_MS`: built for
 * a migration set no checkout runs any more, or grown for a burst of parallel
 * suites that ended. Taken under the member's lease, so no suite can be
 * leasing it meanwhile. No report: an idle member is the pool shrinking, not a
 * leak.
 */
async function reclaimIdlePoolMembers(now: number): Promise<void> {
  const members = await queryRows(await getAdminPool(), {
    sql: `SELECT datname::text AS name, shobj_description(oid, 'pg_database') AS comment FROM pg_database`,
    row: z.object({ name: z.string(), comment: z.string().nullable() }),
  });
  for (const { name, comment } of members) {
    if (parseTestPoolDbName(name) === null) continue;
    // A member with no record yet is being built by its first lease: the
    // lease below refuses it, or (a killed first lease) it is dropped.
    const leasedAt = parseTestPoolRecord(comment)?.leasedAt ?? 0;
    if (now - leasedAt < TEST_POOL_IDLE_TTL_MS) continue;
    const lease = await tryLeaseTestPoolDb(name);
    if (lease === null) continue;
    try {
      // Read again under the lease: a suite may have leased and released it
      // since the listing.
      const [current] = await queryRows(await getAdminPool(), {
        sql: `SELECT shobj_description(oid, 'pg_database') AS comment FROM pg_database WHERE datname = $1`,
        params: [name],
        row: z.object({ comment: z.string().nullable() }),
      });
      if (current === undefined) continue;
      const leasedNow = parseTestPoolRecord(current.comment)?.leasedAt ?? 0;
      if (now - leasedNow < TEST_POOL_IDLE_TTL_MS) continue;
      await dropDatabase({
        unserved: name,
        reason:
          "a test-pool member nobody leased for a day: no backend boots on it",
      });
    } finally {
      await lease.release();
    }
  }
}
