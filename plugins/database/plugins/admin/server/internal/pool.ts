import { readFile } from "@plugins/packages/plugins/timed-fs/core";
import type { Pool } from "pg";
import {
  createDbClient,
  createDbPool,
} from "@plugins/database/plugins/connection/server";
import {
  clusterConnection,
  DATABASE_CONFIG_PATH,
  namespaceCluster,
  parsedDatabaseConfig,
  type ClusterEndpoints,
  type DatabaseConfig,
  type DatabaseConfigFile,
} from "@plugins/database/core";
import {
  DATABASE_CLUSTERS,
  type DatabaseCluster,
} from "@plugins/database/plugins/embedded/core";
import { runtimeNamespace } from "@plugins/infra/plugins/runtime-identity/core";

// The worktree name is ONLY needed for the worktree (non-admin) connection
// string. `getAdminPool()` talks exclusively to the `postgres` system DB, so it
// must import and run in a process that declared no namespace at all (the
// self-contained launcher creates the app DB before any namespace exists). The
// ask is therefore deferred to first use of the worktree path via
// `runtimeNamespace()`, not run at module load — but it is still loud and never
// silently defaulted.

type ConnConfig = ClusterEndpoints["connection"];

// The whole file, parsed: a read that finds none, or finds it malformed, is the
// core reader's one tolerance rule (a plain local Postgres), so it is spelled
// through `parsedDatabaseConfig` rather than re-derived here.
async function readConfig(): Promise<DatabaseConfig> {
  let raw: string | null;
  try {
    raw = await readFile(DATABASE_CONFIG_PATH, "utf-8");
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
    raw = null;
  }
  if (raw !== null) {
    try {
      return parsedDatabaseConfig(JSON.parse(raw) as DatabaseConfigFile);
    } catch (err) {
      if (!(err instanceof SyntaxError)) throw err;
    }
  }
  return parsedDatabaseConfig({
    connection: {
      host: "localhost",
      port: 5432,
      user: process.env.USER ?? "postgres",
    },
    services: [],
  });
}

function buildConnString(conn: ConnConfig, database: string): string {
  if (conn.host.startsWith("/")) {
    return `postgres://${conn.user}@/${database}?host=${encodeURIComponent(conn.host)}&port=${conn.port}`;
  }
  return `postgres://${conn.user}@${conn.host}:${conn.port}/${database}`;
}

// Connection config is read lazily (on first use), not at module load. A pool
// must bind its config when it first connects, not when it is imported: the
// self-contained launcher writes database.json *during* boot, after this module
// is already imported, so an eager read would freeze to the no-config fallback
// and connect to the wrong Postgres. In a normal backend the gateway writes
// database.json before spawning us, so first use is always after the file
// exists — identical behavior, just deferred.
// The read is async (a backend's thread never waits on the disk); concurrent
// first callers share one read, and a failed read is not cached.
let cachedConfig: Promise<DatabaseConfig> | null = null;
function getConfig(): Promise<DatabaseConfig> {
  if (!cachedConfig) {
    const read = readConfig();
    cachedConfig = read;
    read.catch(() => {
      if (cachedConfig === read) cachedConfig = null;
    });
  }
  return cachedConfig;
}

/**
 * The clusters that are distinct on this host: both once its databases are
 * split (decision D46), only `durable` while one cluster holds them all —
 * so a sweep over "every cluster" visits each physical cluster once.
 */
export async function distinctClusters(): Promise<readonly DatabaseCluster[]> {
  return (await getConfig()).split ? DATABASE_CLUSTERS : ["durable"];
}

/** `cluster`'s PgBouncer as this host's config routes it, or undefined when it has none (a system Postgres). */
export async function clusterPgbouncer(
  cluster: DatabaseCluster,
): Promise<ClusterEndpoints["pgbouncer"]> {
  return (await getConfig()).clusters[cluster].pgbouncer;
}

/** Where `cluster`'s Postgres is dialled directly (`clusterConnection`). */
async function getConn(cluster: DatabaseCluster): Promise<ConnConfig> {
  return clusterConnection(await getConfig(), cluster);
}

// Worktree connection string for graphile-worker (the jobs worker, which only
// runs inside a real worktree backend, where a runtime namespace is always
// declared). It is the one export that genuinely needs the worktree name, so it
// is a lazy function — never evaluated at module load. Admin-only importers (such
// as the self-contained launcher, which never starts the jobs worker) leave it
// uncalled, so the module stays import-safe and `getAdminPool()` is reachable in
// a process with no namespace at all; calling this one there fails loud via
// `runtimeNamespace()` rather than returning a silent undefined.
// Its cluster is the namespace's (`namespaceCluster`).
export async function connectionString(): Promise<string> {
  const ns = runtimeNamespace();
  return buildConnString(await getConn(await namespaceCluster(ns)), ns);
}

// Both pools below are built by `createDbPool`, so opening a connection and
// every statement on them carry the connection plugin's deadline (60 s by
// default). Whole-database DDL — `CREATE DATABASE`, `DROP DATABASE … WITH
// (FORCE)`, `ALTER DATABASE … RENAME` — can legitimately run longer, and runs
// through `runDatabaseDdl` (./database-ddl) under its own bound and reason.
// One per cluster: the `postgres` maintenance database of each cluster is a
// different database, and every catalog read or DDL statement below is about
// the cluster it runs on.
const adminPools = new Map<DatabaseCluster, Pool>();

export async function getAdminPool(cluster: DatabaseCluster): Promise<Pool> {
  const built = adminPools.get(cluster);
  if (built) return built;
  const conn = await getConn(cluster);
  // Another caller may have built it while the config was read.
  const raced = adminPools.get(cluster);
  if (raced) return raced;
  const pool = createDbPool({
    name: "admin",
    connectionString: buildConnString(conn, "postgres"),
    max: 1,
    idleTimeoutMillis: 20_000,
  });
  adminPools.set(cluster, pool);
  return pool;
}

/**
 * Release the admin pool's idle client, if one was ever opened.
 *
 * A NO-OP when nothing called `getAdminPool()` — which is the whole reason this
 * exists rather than callers writing `getAdminPool().end()`. That spelling
 * CREATES the pool in order to close it, so a process that never touched the
 * admin database would open a connection to `postgres` on its way out (and,
 * on a host with no database config, throw while doing it).
 *
 * The caller is a long-lived process ending: `./equin build` calls it from
 * its terminal funnel so the CLI exits immediately instead of waiting out the
 * pool's 20s idle timeout.
 */
export async function closeAdminPool(): Promise<void> {
  const pools = [...adminPools.values()];
  adminPools.clear();
  await Promise.all(pools.map((pool) => pool.end()));
}

// An idle client's connection error (the socket dropping between one query and
// `end()`) is handled by `createDbPool` itself, as on every pool.
export async function openShortLivedClient(
  cluster: DatabaseCluster,
  dbName: string,
): Promise<Pool> {
  return createDbPool({
    name: "admin-short-lived",
    connectionString: buildConnString(await getConn(cluster), dbName),
    max: 1,
    idleTimeoutMillis: 1_000,
  });
}

// A one-connection pool on `dbName`, direct (never pgbouncer), that keeps its
// connection between uses instead of closing it when idle: for a watcher that
// must still reach the cluster while NEW connections stall. A lost connection
// (a deadline, the server closing it) leaves the pool, and the next use opens
// another. Does not keep the process alive.
export async function openHeldClient(
  name: "lock-watch",
  cluster: DatabaseCluster,
  dbName: string,
): Promise<Pool> {
  return createDbPool({
    name,
    connectionString: buildConnString(await getConn(cluster), dbName),
    max: 1,
    idleTimeoutMillis: 0,
    allowExitOnIdle: true,
  });
}

// A standalone session on the `postgres` system DB, direct (never pgbouncer),
// for a session-held advisory lock: every process that takes or tests the lock
// meets on the same database, since advisory locks are per-database.
export async function createAdminSession(
  name: "fork-lease",
  cluster: DatabaseCluster,
): Promise<ReturnType<typeof createDbClient>> {
  return createDbClient({
    name,
    connectionString: buildConnString(await getConn(cluster), "postgres"),
  });
}

export async function libpqSubprocessEnv(
  cluster: DatabaseCluster,
): Promise<Record<string, string>> {
  const conn = await getConn(cluster);
  return {
    PGHOST: conn.host,
    PGPORT: String(conn.port),
    PGUSER: conn.user,
  };
}
