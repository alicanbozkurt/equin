import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import type { Pool } from "pg";
import { z } from "zod";
import {
  databaseExists,
  dropDatabase,
  ensureDatabase,
  getAdminPool,
  openShortLivedClient,
} from "@plugins/database/plugins/admin/server";
import {
  buildConnectionString,
  loadDatabaseConfig,
} from "@plugins/database/core";
import { queryRows } from "@plugins/database/plugins/sql-rows/core";
import {
  leaseOrder,
  parseTestPoolDbName,
  parseTestPoolRecord,
  testPoolDbName,
  TEST_POOL_SUFFIX,
  type TestPoolRecord,
} from "../../core/internal/pool-name";
import { tryLeaseTestPoolDb, type TestPoolLease } from "../internal/lease";
import {
  calledSequences,
  clearRows,
  endOtherSessions,
  fingerprint,
  leftAfterReset,
  resetToTemplate,
} from "./reset";

// An isolated database on the ALREADY-RUNNING gateway-owned cluster, for
// DB-backed test suites that must run REAL SQL (triggers, NOTIFY, xid8,
// ON CONFLICT, …) — a fake `db` would prove nothing.
//
// It is a LEASED member of a pool (`test_<n>__testpool`), never created and
// dropped per suite: Postgres forces a checkpoint on every DROP DATABASE, and
// a throwaway per suite was ~1,500 files created and removed. The lease resets
// the member in place first (./reset.ts):
//
//   - it holds this suite's baseline (same key) and the last suite changed no
//     schema (same fingerprint) → only its rows are cleared;
//   - otherwise → back to template1's state, then the baseline is built.
//
// The lease is a session-held advisory lock (../internal/lease.ts): a killed
// run releases it with its connection, and the next lease resets the member.

/**
 * A state every leased database starts from, built once per member and kept
 * across leases while no suite changes its schema.
 */
export interface TestDbBaseline {
  /** Names what `build` leaves, as a function of its inputs (e.g. the migration list's hashes). */
  readonly key: string;
  build(db: NodePgDatabase): Promise<void>;
  /** Tables whose rows `build` writes (unqualified names in `public`): kept across leases, checked unchanged. */
  readonly keptTables: readonly string[];
}

export interface TestDb {
  /** The leased database's name, for a suite that builds its own pools on it. */
  name: string;
  db: NodePgDatabase;
  /**
   * Raw libpq connection string to THIS database, for suites that open their
   * own `new Client({ connectionString })` (e.g. a dedicated LISTEN connection).
   */
  connectionString: string;
  /** Close the handle and give the database back to the pool (the next lease resets it). */
  drop(): Promise<void>;
}

export interface CreateTestDbOptions {
  /** The suite's label, recorded on the member (`\l+`) as who leased it last. Defaults to `"db_test"`. */
  prefix?: string;
  /** The state to start from; none means template1's (an empty `public`). */
  baseline?: TestDbBaseline;
}

/** Lease an isolated database on the running cluster: a drizzle handle, its connection string, and `drop()` for the suite's `afterAll`. */
export async function createTestDb(
  options: CreateTestDbOptions = {},
): Promise<TestDb> {
  const prefix = options.prefix ?? "db_test";
  const baseline = options.baseline ?? null;
  let lease: TestPoolLease;
  try {
    lease = await leaseMember(baseline?.key ?? null);
  } catch (err) {
    // Loud, actionable failure — never a silent skip.
    const detail = err instanceof Error ? err.message : String(err);
    throw new Error(
      `createTestDb: could not lease a test database. These tests require a ` +
        `running embedded Postgres cluster — run ./equin build first. (${detail})`,
    );
  }

  let pool: Pool | null = null;
  let connectionString: string;
  try {
    await prepareMember(lease.name, baseline, `${prefix} pid ${process.pid}`);
    connectionString = buildConnectionString(
      (await loadDatabaseConfig()).connection,
      lease.name,
    );
    pool = await openShortLivedClient(lease.name);
  } catch (err) {
    try {
      if (pool) await pool.end();
    } finally {
      await lease.release();
    }
    throw err;
  }

  const open = pool;
  return {
    name: lease.name,
    db: drizzle(open),
    connectionString,
    async drop() {
      try {
        await open.end();
        // What `DROP DATABASE … WITH (FORCE)` did: no client the suite left
        // open (a LISTEN, a worker) outlives it into the next lease.
        const member = await openShortLivedClient(lease.name);
        try {
          await endOtherSessions(member);
        } finally {
          await member.end();
        }
      } finally {
        await lease.release();
      }
    },
  };
}

/**
 * A free member in `leaseOrder` (holding `key`, then holding nothing, then
 * another baseline idle for an hour); a new one (the smallest free index)
 * when none of those is free. Never a member of another baseline in use: that
 * wiped it, and its next lease replayed every migration (see
 * `TEST_POOL_FOREIGN_TAKEOVER_IDLE_MS`).
 */
async function leaseMember(key: string | null): Promise<TestPoolLease> {
  const rows = await queryRows(await getAdminPool(), {
    sql: `SELECT datname::text AS name, shobj_description(oid, 'pg_database') AS comment
          FROM pg_database WHERE right(datname, ${TEST_POOL_SUFFIX.length}) = $1`,
    params: [TEST_POOL_SUFFIX],
    row: z.object({ name: z.string(), comment: z.string().nullable() }),
  });
  const all = rows.map((r) => ({
    name: r.name,
    index: parseTestPoolDbName(r.name)!,
    record: parseTestPoolRecord(r.comment),
  }));
  const members = leaseOrder(all, key, Date.now());
  for (const m of members) {
    const lease = await tryLeaseTestPoolDb(m.name);
    if (lease === null) continue;
    // The sweep drops a member only under its lease, so it may have dropped
    // this one between the listing and the lock.
    if (await databaseExists(m.name)) return lease;
    await lease.release();
  }
  // Every existing index is taken: leased, or kept for its own baseline.
  const taken = new Set(all.map((m) => m.index));
  for (let index = 0; ; index++) {
    if (taken.has(index)) continue;
    const name = testPoolDbName(index);
    const lease = await tryLeaseTestPoolDb(name);
    if (lease === null) continue; // another process is creating it
    try {
      await ensureDatabase(name);
      // Another process may have grown this index and released it since the
      // listing: the same rule as for a listed member applies.
      const record = await readRecord(name);
      if (leaseOrder([{ name, index, record }], key, Date.now()).length === 0) {
        await lease.release();
        continue;
      }
    } catch (err) {
      await lease.release();
      throw err;
    }
    return lease;
  }
}

/** Reset the leased member for this suite and record what it now holds. */
async function prepareMember(
  name: string,
  baseline: TestDbBaseline | null,
  leasedBy: string,
): Promise<void> {
  const record = await readRecord(name);
  const kept = baseline?.keptTables ?? [];
  let member: Pool | null = await openShortLivedClient(name);
  try {
    await endOtherSessions(member);
    let next: TestPoolRecord;
    if (
      record !== null &&
      record.key === (baseline?.key ?? null) &&
      (await fingerprint(member, kept)) === record.fingerprint
    ) {
      await clearRows(member, kept, record.sequences);
      next = record;
    } else {
      // The record says what the member holds, so it says "nothing" before
      // the reset takes the baseline away. Written after the build only, a
      // build that threw or a run killed mid-build left the member empty
      // under its old baseline's key: every later lease of that key matched
      // it and died reading the kept tables ("relation does not exist" on
      // the migrations ledger) until the sweep dropped
      // the member — on 2026-12-01 it refused a push for two tests the change
      // never touched (task-1796169730-4y3ob6). A fingerprint is an md5, so
      // "" matches no member's: the next lease resets it, baseline or none.
      await writeRecord(member, name, {
        v: 1,
        key: null,
        fingerprint: "",
        sequences: {},
        leasedAt: Date.now(),
        leasedBy,
      });
      await resetToTemplate(member, name);
      const left = await leftAfterReset(member);
      if (left.length > 0) {
        // Something the reset does not know how to take away: start this
        // member over (a forced checkpoint, as every suite once paid).
        console.warn(
          `createTestDb: ${name} kept ${left.join(", ")} after its reset; recreating it. ` +
            `Teach db-test-fixture's resetToTemplate to drop it.`,
        );
        const ended = member;
        member = null;
        await ended.end();
        await dropDatabase({
          unserved: name,
          reason: "a leased test-pool member its reset could not clean",
        });
        await ensureDatabase(name);
        member = await openShortLivedClient(name);
      }
      if (baseline) await baseline.build(drizzle(member));
      next = {
        v: 1,
        key: baseline?.key ?? null,
        fingerprint: await fingerprint(member, kept),
        sequences: await calledSequences(member),
        leasedAt: 0,
        leasedBy: "",
      };
    }
    await writeRecord(member, name, {
      ...next,
      leasedAt: Date.now(),
      leasedBy,
    });
  } finally {
    await member?.end();
  }
}

async function readRecord(name: string): Promise<TestPoolRecord | null> {
  const rows = await queryRows(await getAdminPool(), {
    sql: `SELECT shobj_description(oid, 'pg_database') AS comment FROM pg_database WHERE datname = $1`,
    params: [name],
    row: z.object({ comment: z.string().nullable() }),
  });
  return parseTestPoolRecord(rows[0]?.comment ?? null);
}

async function writeRecord(
  member: Pool,
  name: string,
  record: TestPoolRecord,
): Promise<void> {
  const [stmt] = await queryRows(member, {
    sql: "SELECT format('COMMENT ON DATABASE %I IS %L', $1::text, $2::text) AS stmt",
    params: [name, JSON.stringify(record)],
    row: z.object({ stmt: z.string() }),
  });
  await member.query(stmt!.stmt);
}
