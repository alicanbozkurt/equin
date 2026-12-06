import { createDatabaseSql, namespaceCluster } from "@plugins/database/core";
import type { DatabaseCluster } from "@plugins/database/plugins/embedded/core";
import { queryOne, queryRows } from "@plugins/database/plugins/sql-rows/core";
import {
  NAMESPACE_RE,
  type Namespace,
} from "@plugins/infra/plugins/namespace/core";
import type { HeldBackend } from "@plugins/infra/plugins/worktree/plugins/backend-hold/core";
import { z } from "zod";
import { distinctClusters, getAdminPool } from "./pool";
import { runDatabaseDdl } from "./database-ddl";
import { withPoolerHeld } from "./pooler-hold";

/**
 * Scratch databases the cluster mints for itself, as opposed to an app's.
 *
 * Two producers, both of which build the whole name out of hex/base-36 and
 * underscores, and both of which end the name with the suffix that names the
 * sweep responsible for reclaiming it: `forkTempName`
 * (`f_<sha8>_<rand8>__forking`, swept by `database.fork-temp-sweep`) and
 * `mintTestDbName` (`<prefix>_<pid>_<base36>__testdb`, swept by
 * `database.test-db-sweep`). A scratch database that no sweep can recognise is
 * one nothing ever reclaims, so the suffix is not decoration — it is the whole
 * of each sweeper's admission test. Capped at 63 like a namespace, and for the
 * same reason — Postgres truncates `datname` at 63 bytes silently, so a longer
 * name addresses a database other than the one it spells.
 *
 * A separate arm rather than a widened single regex: these are not namespaces
 * and must never be routable as one, and keeping them apart is what lets the app
 * arm below BE `NAMESPACE_RE` rather than a superset of it.
 */
const INTERNAL_DB_RE = /^[a-z0-9][a-z0-9_]{0,62}$/;

/**
 * The SQL-identifier boundary: every `CREATE`/`DROP DATABASE "${name}"` below
 * interpolates the name, so this is what stands between a caller-supplied string
 * and the cluster.
 *
 * An explicit allowlist of the two things a database in this cluster can BE —
 * never a `.*` with the dangerous characters subtracted, which is the spelling
 * that misses the next one.
 *
 * The app arm is literally `NAMESPACE_RE`, not a lookalike. A namespace IS the
 * database name (see `@plugins/infra/plugins/namespace/core`), so the two rules
 * are one rule with one owner and cannot drift — which is what the old
 * `/^[a-zA-Z0-9_-]+$/` could not say: it had already drifted, rejecting the
 * dotted `<composition>.<checkout>` namespaces the elision rule mints.
 */
function assertSafeName(name: string): void {
  if (NAMESPACE_RE.test(name) || INTERNAL_DB_RE.test(name)) return;
  throw new Error(`Unsafe database name: ${name}`);
}

/** The app databases `cluster` holds (its own `postgres` and templates left out). */
export async function listDatabases(
  cluster: DatabaseCluster,
): Promise<string[]> {
  const rows = await queryRows(await getAdminPool(cluster), {
    // `datname` is a `name`, not `text`; the cast keeps the column's decoded
    // type the one the schema below declares.
    sql: `SELECT datname::text AS datname FROM pg_database
     WHERE datname NOT IN ('template0', 'template1', 'postgres')
     ORDER BY datname`,
    row: z.object({ datname: z.string() }),
  });
  return rows.map((r) => r.datname);
}

/**
 * Every cluster's app databases, each listed once per physical cluster: on a
 * host not split yet both keys hold the same set. For a scan asking of many
 * namespaces whether each has its database —
 * `byCluster[namespaceCluster(ns)].has(ns)` — in one catalog read per cluster.
 */
export async function listDatabasesByCluster(): Promise<
  Readonly<Record<DatabaseCluster, ReadonlySet<string>>>
> {
  const clusters = await distinctClusters();
  const sets = await Promise.all(
    clusters.map(async (c) => new Set(await listDatabases(c))),
  );
  const durable = sets[0]!;
  return { durable, scratch: sets[1] ?? durable };
}

export async function databaseExists(
  cluster: DatabaseCluster,
  name: string,
): Promise<boolean> {
  assertSafeName(name);
  const result = await (
    await getAdminPool(cluster)
  ).query("SELECT 1 FROM pg_database WHERE datname = $1", [name]);
  return result.rowCount !== null && result.rowCount > 0;
}

/**
 * The cluster `ns`'s database is in right now: its own (`namespaceCluster`)
 * first, else any other — a worktree forked before the host's databases were
 * split (decision D46) keeps its database in the durable cluster until its
 * next build moves it. `null` when no cluster holds it.
 *
 * What a "does this namespace have a database" question asks: one asked of
 * the own cluster alone reads a database not moved yet as missing, and a
 * fresh fork queued on that answer strands the real one.
 */
export async function findNamespaceDatabase(
  ns: Namespace,
): Promise<DatabaseCluster | null> {
  const own = await namespaceCluster(ns);
  if (await databaseExists(own, ns)) return own;
  for (const cluster of await distinctClusters())
    if (cluster !== own && (await databaseExists(cluster, ns))) return cluster;
  return null;
}

/**
 * The database a drop removes, and why no backend serves it while it does —
 * one of two things, and the caller must say which:
 *
 * - a `HeldBackend`: a namespace's database, its backend already stopped and
 *   held down by the gateway (`holdBackendDown`,
 *   `infra/worktree/backend-hold`). Dropping one under a live backend cut its
 *   sessions and left it serving against nothing — a backend-exit report, or
 *   errors on every request, for a namespace being torn down
 *   (report-1794167098-q99s8d). Holding first is the only way to get here, so
 *   that order has no other spelling.
 * - `{ cluster, unserved, reason }`: a database no backend ever boots on — a
 *   fork's temp, a test's throwaway, a CLI target whose backend was held
 *   elsewhere — with the cluster it lives in and the reason written down where
 *   a reviewer reads it.
 *
 * A held namespace's cluster is the namespace's (`namespaceCluster`), never
 * restated by the caller.
 */
export type DatabaseToDrop = HeldBackend | UnservedDatabase;

/** A database no backend boots on, where it lives and why it is not served. */
export interface UnservedDatabase {
  readonly cluster: DatabaseCluster;
  readonly unserved: string;
  readonly reason: string;
}

const placeToDrop = async (
  target: DatabaseToDrop,
): Promise<{ cluster: DatabaseCluster; name: string }> =>
  "unserved" in target
    ? { cluster: target.cluster, name: target.unserved }
    : {
        cluster: await namespaceCluster(target.namespace),
        name: target.namespace,
      };

export async function dropDatabase(target: DatabaseToDrop): Promise<void> {
  const { cluster, name } = await placeToDrop(target);
  assertSafeName(name);
  // Terminates the database's sessions, waits for them to exit, then removes
  // all of its files: the database-DDL bound, not the 60 s default.
  await runDatabaseDdl(
    cluster,
    `DROP DATABASE ${name} WITH (FORCE): terminates its sessions and removes its files`,
    `DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`,
  );
}

/**
 * Drop a held namespace's database wherever it is: in its own cluster
 * (`namespaceCluster`) and in the other one, where a database made before the
 * host's databases were split (decision D46) may still be. A namespace names
 * one database, so a database of its name in either cluster is its. `false`
 * when there was none.
 */
export async function dropNamespaceDatabase(
  held: HeldBackend,
): Promise<boolean> {
  const own = await namespaceCluster(held.namespace);
  let dropped = false;
  for (const cluster of await distinctClusters()) {
    if (!(await databaseExists(cluster, held.namespace))) continue;
    await dropDatabase(
      cluster === own
        ? held
        : {
            cluster,
            unserved: held.namespace,
            reason: `its namespace's copy from before the split; its backend is held down`,
          },
    );
    dropped = true;
  }
  return dropped;
}

/**
 * Drop an unserved database only if no session is connected to it — `DROP
 * DATABASE` without `FORCE`, so it never cuts a session that is using it.
 * `"in-use"` (Postgres's 55006, object_in_use) is an answer, not a failure:
 * the caller leaves the database for a later drop. Any other error throws.
 */
export async function dropDatabaseIfIdle(
  target: UnservedDatabase,
): Promise<"dropped" | "in-use"> {
  const name = target.unserved;
  assertSafeName(name);
  try {
    await runDatabaseDdl(
      target.cluster,
      `DROP DATABASE ${name} (only if idle): removes its files`,
      `DROP DATABASE IF EXISTS "${name}"`,
    );
    return "dropped";
  } catch (err) {
    if ((err as { code?: unknown }).code === "55006") return "in-use";
    throw err;
  }
}

// Create `name` if it does not already exist. `CREATE DATABASE` cannot run in a
// transaction and Postgres has no `IF NOT EXISTS` for databases, so the
// `databaseExists` guard is the idempotency mechanism; the `42P04`
// (duplicate_database) catch closes the TOCTOU window when a concurrent creator
// wins the race. Any other error is re-thrown loudly.
export async function ensureDatabase(
  cluster: DatabaseCluster,
  name: string,
): Promise<void> {
  assertSafeName(name);
  if (await databaseExists(cluster, name)) return;
  try {
    // Copies the template database and waits on the database-object lock: the
    // database-DDL bound, not the 60 s default.
    await runDatabaseDdl(
      cluster,
      `CREATE DATABASE ${name}: copies the template database`,
      createDatabaseSql(name),
    );
  } catch (err) {
    if (
      err instanceof Error &&
      "code" in err &&
      (err as { code?: string }).code === "42P04"
    ) {
      return;
    }
    throw err;
  }
}

/**
 * Drop a held namespace's database and create it empty — one step as every
 * client of the pooler sees it: no login reaches the database while it is missing, so none can fail
 * and leave PgBouncer refusing the recreated database from its cached error
 * (see `withPoolerHeld`). A reset-to-empty must use this, never
 * `dropDatabase` then `ensureDatabase`.
 */
export async function recreateDatabase(held: HeldBackend): Promise<void> {
  const name = held.namespace;
  const cluster = await namespaceCluster(name);
  assertSafeName(name);
  await withPoolerHeld(cluster, name, async () => {
    await dropDatabase(held);
    await ensureDatabase(cluster, name);
  });
}

/**
 * A database as the catalog lists it: `ready`, or `half-dropped` — a `DROP
 * DATABASE` that was interrupted (its client killed or cancelled mid-drop)
 * after it marked the database invalid (`datconnlimit = -2`, written by every
 * Postgres release since the November 2023 minors). A half-dropped database
 * refuses every connection, may have lost some or all of its files, and the
 * only thing Postgres lets anyone do with it is drop it again (`DROP DATABASE
 * IF EXISTS` finishes the job). The mark is an in-place write, so a drop
 * still running shows it too: only who holds the database (a lease, a TTL)
 * tells the two apart.
 */
export type DatabaseState = "ready" | "half-dropped";

/**
 * What a database's files on disk come to, as `pg_database_size` answers:
 * `measured` bytes, or `no-files` — the catalog lists the database but its
 * directory is gone. `pg_database_size` answers NULL then (not an error: it
 * sums a missing directory to 0 and turns 0 into NULL), which is what a
 * half-dropped database leaves once its drop removed the files.
 */
export type DatabaseSize =
  | { readonly kind: "measured"; readonly bytes: number }
  | { readonly kind: "no-files" };

const stateOf = (invalid: boolean): DatabaseState =>
  invalid ? "half-dropped" : "ready";

/** `name`'s state, or `absent` when the catalog does not list it. */
export async function databaseState(
  cluster: DatabaseCluster,
  name: string,
): Promise<DatabaseState | "absent"> {
  assertSafeName(name);
  const rows = await queryRows(await getAdminPool(cluster), {
    sql: "SELECT datconnlimit = -2 AS invalid FROM pg_database WHERE datname = $1",
    params: [name],
    row: z.object({ invalid: z.boolean() }),
  });
  const [row] = rows;
  return row === undefined ? "absent" : stateOf(row.invalid);
}

/**
 * `name`'s state and its files' size, read in one statement so the size is
 * judged against the state it was read with — or `absent` when the catalog no
 * longer lists it (dropped since the caller listed it). For a sweep about to DROP a database this is the last moment the number
 * exists, and "how much was this costing" is most of why anyone reads the
 * report afterwards.
 */
export async function inspectDatabase(
  cluster: DatabaseCluster,
  name: string,
): Promise<
  | { readonly state: "absent" }
  | { readonly state: DatabaseState; readonly size: DatabaseSize }
> {
  assertSafeName(name);
  const rows = await queryRows(await getAdminPool(cluster), {
    sql: `SELECT datconnlimit = -2 AS invalid,
            pg_database_size(oid)::bigint::double precision AS bytes
          FROM pg_database WHERE datname = $1`,
    params: [name],
    row: z.object({ invalid: z.boolean(), bytes: z.number().nullable() }),
  });
  const [row] = rows;
  if (row === undefined) return { state: "absent" };
  return {
    state: stateOf(row.invalid),
    size:
      row.bytes === null
        ? { kind: "no-files" }
        : { kind: "measured", bytes: row.bytes },
  };
}

// Number of active backend connections to `name` (via pg_stat_activity). Used
// by the fork-temp sweep to avoid dropping a temp that an in-flight fork's
// pg_restore still holds a connection to.
export async function countActiveConnections(
  cluster: DatabaseCluster,
  name: string,
): Promise<number> {
  // A bare aggregate always returns exactly one row, so an absent row is a
  // broken assumption rather than "no connections" — `queryOne` says so.
  const { n } = await queryOne(await getAdminPool(cluster), {
    sql: "SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname = $1",
    params: [name],
    row: z.object({ n: z.number() }),
  });
  return n;
}
