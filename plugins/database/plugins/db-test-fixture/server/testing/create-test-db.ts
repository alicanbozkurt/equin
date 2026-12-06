import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import type { Pool } from "pg";
import { z } from "zod";
import { databaseState } from "@plugins/database/plugins/admin/server/testing";
import {
  dropDatabase,
  ensureDatabase,
  getAdminPool,
  openShortLivedClient,
} from "@plugins/database/plugins/admin/server";
import {
  buildConnectionString,
  clusterConnection,
  loadDatabaseConfig,
} from "@plugins/database/core";
import type { DatabaseCluster } from "@plugins/database/plugins/embedded/core";
import { queryRows } from "@plugins/database/plugins/sql-rows/core";
import {
  leaseOrder,
  parseTestPoolDbName,
  parseTestPoolRecord,
  testPoolDbName,
  TEST_POOL_SUFFIX,
  type TestPoolRecord,
} from "../../core/internal/pool-name";
import type { SourceSet } from "@plugins/packages/plugins/source-digest/core";
import { sourceDigest } from "@plugins/packages/plugins/source-digest/server";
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

/** The leased member a baseline (or a layer of one) is built on. */
export interface TestDbTarget {
  readonly db: NodePgDatabase;
  /** libpq connection string to the member, for an installer that opens its own connection. */
  readonly connectionString: string;
}

/**
 * A state every leased database starts from, built once per member and kept
 * across leases while no suite changes its schema.
 */
export interface TestDbBaseline {
  /** Names what `build` leaves, as a function of its inputs (e.g. the migration list's hashes). */
  readonly key: string;
  build(target: TestDbTarget): Promise<void>;
  /** Tables whose rows `build` writes (unqualified names in `public`, or `schema.table`): kept across leases, checked unchanged. */
  readonly keptTables: readonly string[];
}

/**
 * DDL a suite needs on top of a baseline (a queue schema, the change feed's
 * triggers, …), declared so it becomes part of the baseline: a member built
 * with it is reused with only its rows cleared, where installing it in the
 * suite changed the member's schema and made its next lease rebuild the
 * whole baseline (every migration).
 */
export interface TestDbLayer {
  /** What the layer is (`[A-Za-z0-9_.:-]`), as the key names it. */
  readonly id: string;
  /**
   * The data `build` installs from (DDL text, declarations, a library
   * version), as a digest — never read from the database.
   */
  readonly digest: string;
  /**
   * The code `build` runs, folded into the key as its source digest
   * (`packages/source-digest`): the module that holds the install includes
   * itself (`set.include(import.meta)`), so a checkout whose installer
   * differs never reuses a member another checkout built. `{ none }` only
   * when `build` runs nothing `digest` does not already name.
   */
  readonly code: SourceSet | { readonly none: string };
  build(target: TestDbTarget): Promise<void>;
  /** Tables whose rows `build` writes, kept across leases like the baseline's. */
  readonly keptTables?: readonly string[];
}

/** `base` with `layer` built on top of it, keyed by both (and the layer's code). */
export async function extendBaseline(
  base: TestDbBaseline,
  layer: TestDbLayer,
): Promise<TestDbBaseline> {
  if (!/^[A-Za-z0-9_.:-]+$/.test(layer.id) || layer.digest.length === 0) {
    throw new Error(
      `extendBaseline: layer id "${layer.id}" must be [A-Za-z0-9_.:-]+ with a non-empty digest`,
    );
  }
  const code =
    "none" in layer.code
      ? ""
      : `.${(await sourceDigest([layer.code])).slice(0, 12)}`;
  return {
    key: `${base.key}+${layer.id}@${layer.digest}${code}`,
    async build(target) {
      await base.build(target);
      await layer.build(target);
    },
    keptTables: [...base.keptTables, ...(layer.keptTables ?? [])],
  };
}

export interface TestDb {
  /** The cluster the leased database lives in. */
  cluster: DatabaseCluster;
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
  /**
   * Why this suite changes its baseline's schema, when that is what it
   * tests (an installer, a migration). Without it, `drop()` throws when the
   * schema differs from the baseline's: the member's next lease would
   * rebuild the whole baseline (every migration, 13–40 MB of WAL), so DDL a
   * suite merely needs belongs in the baseline (`extendBaseline`).
   */
  changesSchema?: string;
  /**
   * The cluster to lease from (each has its own pool). Default `scratch`: a
   * test database is a throwaway, and the crash-unsafe cluster is where
   * throwaways live (decision D46). `durable` only for a suite whose subject is
   * that cluster itself (lane isolation: main's PgBouncer and lane caps).
   */
  cluster?: DatabaseCluster;
}

/** Lease an isolated database on the running cluster: a drizzle handle, its connection string, and `drop()` for the suite's `afterAll`. */
export async function createTestDb(
  options: CreateTestDbOptions = {},
): Promise<TestDb> {
  const prefix = options.prefix ?? "db_test";
  const baseline = options.baseline ?? null;
  const cluster = options.cluster ?? "scratch";
  let lease: TestPoolLease;
  try {
    lease = await leaseMember(cluster, baseline?.key ?? null);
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
    connectionString = buildConnectionString(
      clusterConnection(await loadDatabaseConfig(), cluster),
      lease.name,
    );
    await prepareMember(
      cluster,
      lease.name,
      connectionString,
      baseline,
      `${prefix} pid ${process.pid}`,
    );
    pool = await openShortLivedClient(cluster, lease.name);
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
    cluster,
    name: lease.name,
    db: drizzle(open),
    connectionString,
    async drop() {
      let changed: string | null = null;
      try {
        await open.end();
        // What `DROP DATABASE … WITH (FORCE)` did: no client the suite left
        // open (a LISTEN, a worker) outlives it into the next lease.
        const member = await openShortLivedClient(cluster, lease.name);
        try {
          await endOtherSessions(member);
          if (baseline !== null) {
            changed = await schemaChangeOf(
              member,
              cluster,
              lease.name,
              baseline,
            );
            // A changed member no longer holds its baseline: recorded so, the
            // next lease of the baseline prefers a member that still does,
            // and rebuilds this one only when none is free.
            if (changed !== null) {
              await writeRecord(
                member,
                lease.name,
                holdsNothing(`${prefix} pid ${process.pid}`),
              );
            }
          }
        } finally {
          await member.end();
        }
      } finally {
        await lease.release();
      }
      if (changed !== null && options.changesSchema === undefined) {
        // No flaw to design away: a suite's connection must run any SQL the
        // code under test runs, so the fixture cannot refuse DDL up front.
        // What it can do is name the suite, once, at the cost it causes.
        throw new Error(
          `createTestDb: suite "${prefix}" changed the schema of its baseline (${changed}). ` +
            `The member's next lease rebuilds the whole baseline — every migration, 13–40 MB of WAL. ` +
            `Declare the DDL the suite needs as part of its baseline (createMigratedTestDb's \`derived\` / \`layers\`, ` +
            `or extendBaseline), or, when the DDL is what the suite tests, pass changesSchema: "<why>".`,
        );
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
async function leaseMember(
  cluster: DatabaseCluster,
  key: string | null,
): Promise<TestPoolLease> {
  const rows = await queryRows(await getAdminPool(cluster), {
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
    const lease = await tryLeaseTestPoolDb(cluster, m.name);
    if (lease === null) continue;
    // The sweep drops a member only under its lease, so it may have dropped
    // this one between the listing and the lock.
    const state = await databaseState(cluster, m.name);
    if (state === "ready") return lease;
    if (state === "half-dropped") {
      // A run killed inside a recreate's drop left it invalid: it refuses
      // every connection. Held by our lease, nobody else is dropping it, so
      // finish the drop and start the member over empty (it records nothing
      // now: the drop took its comment, and the reset builds the baseline).
      try {
        await dropDatabase({
          cluster,
          unserved: m.name,
          reason:
            "a half-dropped test-pool member: finishing its interrupted drop",
        });
        await ensureDatabase(cluster, m.name);
      } catch (err) {
        await lease.release();
        throw err;
      }
      return lease;
    }
    await lease.release();
  }
  // Every existing index is taken: leased, or kept for its own baseline.
  const taken = new Set(all.map((m) => m.index));
  for (let index = 0; ; index++) {
    if (taken.has(index)) continue;
    const name = testPoolDbName(index);
    const lease = await tryLeaseTestPoolDb(cluster, name);
    if (lease === null) continue; // another process is creating it
    try {
      await ensureDatabase(cluster, name);
      // Another process may have grown this index and released it since the
      // listing: the same rule as for a listed member applies.
      const record = await readRecord(cluster, name);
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

/**
 * How the member's schema differs from the baseline it was leased with, or
 * null when it does not: its fingerprint against the record the lease wrote.
 */
async function schemaChangeOf(
  member: Pool,
  cluster: DatabaseCluster,
  name: string,
  baseline: TestDbBaseline,
): Promise<string | null> {
  const record = await readRecord(cluster, name);
  if (record === null || record.key !== baseline.key) {
    return `the member no longer records baseline ${baseline.key}`;
  }
  const now = await fingerprint(member, baseline.keptTables);
  return now === record.fingerprint
    ? null
    : `baseline ${baseline.key}: its catalogs, settings or kept tables moved`;
}

/** Reset the leased member for this suite and record what it now holds. */
async function prepareMember(
  cluster: DatabaseCluster,
  name: string,
  connectionString: string,
  baseline: TestDbBaseline | null,
  leasedBy: string,
): Promise<void> {
  const record = await readRecord(cluster, name);
  const kept = baseline?.keptTables ?? [];
  let member: Pool | null = await openShortLivedClient(cluster, name);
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
      await writeRecord(member, name, holdsNothing(leasedBy));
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
          cluster,
          unserved: name,
          reason: "a leased test-pool member its reset could not clean",
        });
        await ensureDatabase(cluster, name);
        member = await openShortLivedClient(cluster, name);
      }
      if (baseline) {
        await baseline.build({ db: drizzle(member), connectionString });
      }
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

/**
 * The record of a member that holds no baseline: no key, and a fingerprint
 * (an md5 elsewhere) no member has, so its next lease resets it.
 */
function holdsNothing(leasedBy: string): TestPoolRecord {
  return {
    v: 1,
    key: null,
    fingerprint: "",
    sequences: {},
    leasedAt: Date.now(),
    leasedBy,
  };
}

async function readRecord(
  cluster: DatabaseCluster,
  name: string,
): Promise<TestPoolRecord | null> {
  const rows = await queryRows(await getAdminPool(cluster), {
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
