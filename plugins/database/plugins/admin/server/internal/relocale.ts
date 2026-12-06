import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { z } from "zod";
import {
  createDatabaseSql,
  DATABASE_LOCALE,
  describeDatabaseCollation,
} from "@plugins/database/core";
import { pgClientBin } from "@plugins/database/plugins/client-tools/server";
import { withQueryDeadline } from "@plugins/database/plugins/connection/server";
import { queryOne, queryRows } from "@plugins/database/plugins/sql-rows/core";
import { spawnCaptured } from "@plugins/infra/plugins/spawn/core";
import type { HeldBackend } from "@plugins/infra/plugins/worktree/plugins/backend-hold/core";
import { hashHex } from "@plugins/packages/plugins/string-hash/core";
import { namespaceCluster } from "@plugins/database/core";
import type { DatabaseCluster } from "@plugins/database/plugins/embedded/core";
import type { Namespace } from "@plugins/infra/plugins/namespace/core";
import { runDatabaseDdl } from "./database-ddl";
import { databaseExists } from "./databases";
import { getAdminPool, libpqSubprocessEnv, openShortLivedClient } from "./pool";
import { withPoolerHeld } from "./pooler-hold";

// Moving a database onto the declared locale (`database/core`'s
// DATABASE_LOCALE). A database's default collation cannot change in place, so
// the data moves: dump, restore into a database created with the declared
// locale (every index rebuilt under it), compare, swap names. The old database
// is KEPT under a name of its own (`relocaleBackupName`) — the rollback — until
// `dropLocaleMoveBackup` removes it.
//
// Under a backend hold (the namespace's backend stopped and held down through
// the gateway) and a pooler hold (PgBouncer pauses the database), and the old
// database renamed away before anything is read: a straggler that dials the
// name in the window finds no database, so no write can land in the copy's
// source after its dump started. Main's database was imported from a system
// Postgres on libc en_US.UTF-8 (D40, dec-1796305243-hjo6ik).

/** The kept original's name: within 63 bytes whatever the namespace's length. */
export function relocaleBackupName(name: string): string {
  return `rl_${hashHex(name).slice(0, 12)}__relocale_old`;
}

/** The copy's name while it is filled. */
function relocaleCopyName(name: string): string {
  return `rl_${hashHex(name).slice(0, 12)}__relocale_new`;
}

/** Each step's wall time, in ms. */
export type RelocaleTimings = Record<
  "rename-away" | "dump" | "restore" | "analyze" | "verify" | "publish",
  number
>;

export type RelocaleOutcome =
  | { readonly kind: "already-declared" }
  | {
      readonly kind: "moved";
      /** The collation it had. */
      readonly from: string;
      /** Where the original is kept. */
      readonly backup: string;
      readonly tables: number;
      readonly rows: number;
      /** Generated columns, recomputed by the restore under the new locale (not compared). */
      readonly recomputed: readonly string[];
      readonly timings: RelocaleTimings;
    };

const CollationRow = z.object({
  provider: z.string(),
  collate: z.string(),
  locale: z.string().nullable(),
  acl: z.string().nullable(),
  comment: z.string().nullable(),
  owner_is_me: z.boolean(),
});

/** Throws `55006` (object in use) unless nothing else is connected to `db`. */
async function renameDatabase(
  c: DatabaseCluster,
  from: string,
  to: string,
  what: string,
) {
  await runDatabaseDdl(c, what, `ALTER DATABASE "${from}" RENAME TO "${to}"`);
}

/**
 * Rename `name` away, ending every other session on it first. A session can
 * connect between the terminate and the rename (a direct dialer: PgBouncer is
 * held), so a rename refused for one is retried a few times, then fails loudly.
 */
async function renameAwayFromStragglers(
  c: DatabaseCluster,
  name: string,
  to: string,
) {
  const pool = await getAdminPool(c);
  for (let attempt = 1; ; attempt++) {
    await pool.query(
      "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()",
      [name],
    );
    try {
      await renameDatabase(c, name, to, `relocale ${name}: rename it away`);
      return;
    } catch (err) {
      const inUse = (err as { code?: unknown }).code === "55006";
      if (!inUse || attempt >= 5) throw err;
    }
  }
}

/** Database-level settings (`ALTER DATABASE … SET`, `ALTER ROLE … IN DATABASE … SET`): a dump without --create does not carry them. */
async function copyDatabaseSettings(
  c: DatabaseCluster,
  from: string,
  to: string,
) {
  await runDatabaseDdl(
    c,
    `relocale: copy ${from}'s database settings to ${to}`,
    `DO $$ DECLARE r record; k text; v text; BEGIN
  FOR r IN SELECT s.setrole, unnest(s.setconfig) AS kv FROM pg_db_role_setting s
           JOIN pg_database d ON d.oid = s.setdatabase WHERE d.datname = '${from}' LOOP
    k := split_part(r.kv, '=', 1);
    v := substring(r.kv FROM position('=' IN r.kv) + 1);
    -- A list setting (search_path, …) is stored as its printed list, which
    -- one quoted literal would turn into a single element: refused, loudly.
    IF position(',' IN v) > 0 THEN
      RAISE EXCEPTION 'relocale: database setting % = % is a list; copy it by hand', k, v;
    END IF;
    IF r.setrole = 0 THEN
      EXECUTE format('ALTER DATABASE %I SET %s = %L', '${to}', k, v);
    ELSE
      EXECUTE format('ALTER ROLE %I IN DATABASE %I SET %s = %L',
        (SELECT rolname FROM pg_roles WHERE oid = r.setrole), '${to}', k, v);
    END IF;
  END LOOP; END $$`,
  );
}

const TableHash = z.object({ n: z.coerce.number(), h: z.string() });
const TableRow = z.object({
  t: z.string(),
  generated: z.array(z.string()),
});

/**
 * Every table's row count and an order-free hash of its rows, as JSON (whose
 * text does not depend on the locale, unlike a record's: `r::text` quotes by
 * libc's isspace). Plain tables only: a partitioned parent's rows are its
 * leaves'. Generated columns are left out — the restore recomputed
 * them under the new locale (full-text search's tsvector parses by it).
 */
async function tableHashes(c: DatabaseCluster, db: string) {
  const pool = await openShortLivedClient(c, db);
  // A full scan of a large table (traces: ~1 GB on main) outlasts the 60 s
  // default; this is a held move a person watches.
  return withQueryDeadline(
    { ms: VERIFY_DEADLINE_MS, reason: `relocale: hash every table of ${db}` },
    () => hashAll(pool),
  ).finally(() => pool.end());
}

const VERIFY_DEADLINE_MS = 30 * 60_000;

async function hashAll(pool: Awaited<ReturnType<typeof openShortLivedClient>>) {
  const tables = await queryRows(pool, {
    sql: `SELECT format('%I.%I', n.nspname, c.relname) AS t,
              coalesce(array_agg(a.attname::text ORDER BY a.attname) FILTER (WHERE a.attgenerated <> ''), '{}') AS generated
            FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
            LEFT JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped
            WHERE c.relkind = 'r' AND n.nspname NOT IN ('pg_catalog', 'information_schema') AND n.nspname NOT LIKE 'pg_toast%'
            GROUP BY 1 ORDER BY 1`,
    row: TableRow,
  });
  const out = new Map<string, { n: number; h: string }>();
  for (const { t, generated } of tables) {
    const drop = generated.length
      ? ` - ARRAY[${generated.map((g) => `'${g.replaceAll("'", "''")}'`).join(",")}]::text[]`
      : "";
    out.set(
      t,
      await queryOne(pool, {
        sql: `SELECT count(*) AS n, coalesce(sum(('x' || substr(md5((to_jsonb(r)${drop})::text), 1, 15))::bit(60)::bigint::numeric), 0)::text AS h FROM ${t} r`,
        row: TableHash,
      }),
    );
  }
  const recomputed = tables.flatMap((t) =>
    t.generated.map((g) => `${t.t}.${g}`),
  );
  return { hashes: out, recomputed };
}

async function runTool(argv: string[], env: Record<string, string>) {
  const r = await spawnCaptured(argv, {
    env: { ...process.env, ...env },
    unbounded:
      "a held move a person watches: the dump and restore take as long as the database's size",
  });
  if (r.exitCode !== 0)
    throw new Error(
      `${argv[0]} exited ${r.exitCode ?? r.signalCode}: ${r.stderr.slice(-4000)}`,
    );
}

const DbFacts = z.object({
  oid: z.coerce.number(),
  provider: z.string(),
  locale: z.string().nullable(),
  allowconn: z.boolean(),
});

/** `name`'s catalog row, or null when no database has that name. */
async function dbFacts(c: DatabaseCluster, name: string) {
  const rows = await queryRows(await getAdminPool(c), {
    sql: "SELECT oid, datlocprovider AS provider, datlocale AS locale, datallowconn AS allowconn FROM pg_database WHERE datname = $1",
    params: [name],
    row: DbFacts,
  });
  return rows[0] ?? null;
}

const dropDb = (c: DatabaseCluster, db: string, what: string) =>
  runDatabaseDdl(c, what, `DROP DATABASE "${db}" WITH (FORCE)`);

/**
 * Hold `name` with an empty database that refuses every connection, while the
 * real one is renamed away. Whatever ensures `name` exists meanwhile — the
 * cluster start's base database, a deploy's `ensureDatabase` — finds it and
 * creates nothing; whatever dials it fails loudly. Answers its oid, so only
 * this placeholder is ever dropped.
 */
async function holdNameWithPlaceholder(
  c: DatabaseCluster,
  name: string,
): Promise<number> {
  await runDatabaseDdl(
    c,
    `relocale ${name}: hold the name with a placeholder`,
    createDatabaseSql(name),
  );
  await runDatabaseDdl(
    c,
    `relocale ${name}: the placeholder refuses connections`,
    `ALTER DATABASE "${name}" ALLOW_CONNECTIONS false`,
  );
  const facts = await dbFacts(c, name);
  if (facts === null) throw new Error(`relocale ${name}: placeholder vanished`);
  return facts.oid;
}

/** Drop `name` only if it is still the placeholder this move made. */
async function dropPlaceholder(
  c: DatabaseCluster,
  name: string,
  oid: number,
): Promise<void> {
  const facts = await dbFacts(c, name);
  if (facts === null) return;
  if (facts.oid !== oid || facts.allowconn)
    throw new Error(
      `relocale ${name}: "${name}" is no longer this move's placeholder (something replaced it); left alone.`,
    );
  await dropDb(c, name, `relocale ${name}: drop the placeholder`);
}

/** Runs every step, then throws the first failure (each step is independent). */
async function allSteps(steps: (() => Promise<void>)[]): Promise<void> {
  const errors: unknown[] = [];
  for (const step of steps) {
    try {
      await step();
    } catch (err) {
      errors.push(err);
    }
  }
  if (errors.length > 0)
    throw new AggregateError(errors, errors.map(String).join("; "));
}

/**
 * Move a held namespace's database onto the declared locale, keeping the
 * original as `relocaleBackupName(name)`. The original is only ever renamed,
 * never dropped. Any failure before the publish puts it back under its name
 * (the placeholder and the copy go) and rethrows; the caller still ends the
 * backend hold. `jobs`: parallel dump/restore workers.
 */
export async function moveDatabaseToDeclaredLocale(
  held: HeldBackend,
  opts: { jobs: number; log: (line: string) => void },
): Promise<RelocaleOutcome> {
  const name = held.namespace;
  const c = await namespaceCluster(name);
  const backup = relocaleBackupName(name);
  const copy = relocaleCopyName(name);
  const { log } = opts;
  const pool = await getAdminPool(c);
  const before = await queryOne(pool, {
    sql: `SELECT d.datlocprovider AS provider, d.datcollate AS collate, d.datlocale AS locale,
            d.datacl::text AS acl, shobj_description(d.oid, 'pg_database') AS comment,
            d.datdba = (SELECT oid FROM pg_roles WHERE rolname = current_user) AS owner_is_me
          FROM pg_database d WHERE d.datname = $1`,
    params: [name],
    row: CollationRow,
  });
  if (
    before.provider === "b" &&
    before.locale === DATABASE_LOCALE.builtinLocale
  )
    return { kind: "already-declared" };
  // What a dump without --create does not carry, and this does not copy:
  // refused rather than silently dropped.
  if (before.acl !== null || before.comment !== null || !before.owner_is_me)
    throw new Error(
      `relocale ${name}: it has a database ACL, comment or another owner, which this move does not carry over; nothing was touched.`,
    );
  for (const leftover of [backup, copy])
    if (await databaseExists(c, leftover))
      throw new Error(
        `relocale ${name}: "${leftover}" already exists (an earlier move's backup or copy); drop or restore it first. Nothing was touched.`,
      );
  const from = describeDatabaseCollation(before);
  const env = {
    ...(await libpqSubprocessEnv(c)),
    PGOPTIONS: "-c maintenance_work_mem=512MB",
  };
  const timings: Partial<RelocaleTimings> = {};
  const timed = async <T>(
    step: keyof RelocaleTimings,
    fn: () => Promise<T>,
  ) => {
    const t0 = performance.now();
    log(`  ${step}...`);
    const r = await fn();
    timings[step] = Math.round(performance.now() - t0);
    log(`  ${step}: ${(timings[step] / 1000).toFixed(1)} s`);
    return r;
  };

  return withPoolerHeld(c, name, async () => {
    await timed("rename-away", () => renameAwayFromStragglers(c, name, backup));
    let placeholder: number | null = null;
    let dir: string | null = null;
    try {
      placeholder = await holdNameWithPlaceholder(c, name);
      dir = await mkdtemp(join(tmpdir(), "db-relocale-"));
      const dump = join(dir, "dump");
      await timed("dump", async () =>
        runTool(
          [
            await pgClientBin("pg_dump"),
            "-Fd",
            "-j",
            String(opts.jobs),
            "-f",
            dump,
            backup,
          ],
          env,
        ),
      );
      await timed("restore", async () => {
        await runDatabaseDdl(
          c,
          `relocale ${name}: create its copy`,
          createDatabaseSql(copy),
        );
        await runTool(
          [
            await pgClientBin("pg_restore"),
            "-j",
            String(opts.jobs),
            "--exit-on-error",
            "-d",
            copy,
            dump,
          ],
          env,
        );
        await copyDatabaseSettings(c, backup, copy);
      });
      await timed("analyze", async () =>
        runTool(
          [
            await pgClientBin("vacuumdb"),
            "--analyze-only",
            "-j",
            String(opts.jobs),
            "-d",
            copy,
          ],
          env,
        ),
      );
      const { rows, tables, recomputed } = await timed("verify", async () => {
        const [a, b] = await Promise.all([
          tableHashes(c, backup),
          tableHashes(c, copy),
        ]);
        const differ = [
          ...new Set([...a.hashes.keys(), ...b.hashes.keys()]),
        ].filter(
          (t) =>
            a.hashes.get(t)?.n !== b.hashes.get(t)?.n ||
            a.hashes.get(t)?.h !== b.hashes.get(t)?.h,
        );
        if (differ.length > 0)
          throw new Error(
            `relocale ${name}: the copy differs from the original in ${differ.length} table(s): ${differ.slice(0, 10).join(", ")}`,
          );
        let n = 0;
        for (const v of a.hashes.values()) n += v.n;
        return { rows: n, tables: a.hashes.size, recomputed: a.recomputed };
      });
      const placeholderOid = placeholder;
      await timed("publish", async () => {
        await dropPlaceholder(c, name, placeholderOid);
        placeholder = null;
        await renameDatabase(
          c,
          copy,
          name,
          `relocale ${name}: publish the copy`,
        );
      });
      return {
        kind: "moved",
        from,
        backup,
        tables,
        rows,
        recomputed,
        timings: timings as RelocaleTimings,
      } as const;
    } catch (err) {
      // Put the original back under its name first; the copy goes after.
      log(`  failed — putting "${name}" back: ${String(err)}`);
      const ph = placeholder;
      try {
        await allSteps([
          async () => {
            if (ph !== null) await dropPlaceholder(c, name, ph);
          },
          async () => {
            if ((await dbFacts(c, name)) === null)
              await renameDatabase(
                c,
                backup,
                name,
                `relocale ${name}: put it back`,
              );
            else
              throw new Error(
                `relocale ${name}: "${name}" exists and is not the original, which stays as "${backup}" — resolve by hand.`,
              );
          },
          async () => {
            if (await databaseExists(c, copy))
              await dropDb(c, copy, `relocale ${name}: drop the failed copy`);
          },
        ]);
      } catch (putBack) {
        throw new AggregateError(
          [err, putBack],
          `relocale ${name} failed (${String(err)}) AND putting it back failed (${String(putBack)})`,
        );
      }
      throw err;
    } finally {
      if (dir !== null) await rm(dir, { recursive: true, force: true });
    }
  });
}

/**
 * Undo a move: the kept original takes the name back, the moved database is
 * dropped. Every write made since the move is LOST. Re-runnable: a revert that
 * stopped half-way (the moved database already renamed aside) goes on.
 */
export async function revertLocaleMove(held: HeldBackend): Promise<void> {
  const name = held.namespace;
  const c = await namespaceCluster(name);
  const backup = relocaleBackupName(name);
  if (!(await databaseExists(c, backup)))
    throw new Error(
      `relocale ${name}: no kept original ("${backup}") to go back to.`,
    );
  const rejected = relocaleCopyName(name);
  await withPoolerHeld(c, name, async () => {
    if (await databaseExists(c, name)) {
      if (await databaseExists(c, rejected))
        throw new Error(
          `relocale ${name}: both "${name}" and "${rejected}" exist; resolve by hand.`,
        );
      await renameAwayFromStragglers(c, name, rejected);
    }
    await renameDatabase(c, backup, name, `relocale ${name}: revert`);
    if (await databaseExists(c, rejected))
      await dropDb(c, rejected, `relocale ${name}: drop the reverted copy`);
  });
}

/**
 * Drop a move's kept original — only once the move landed: `name` exists, is
 * on the declared locale, accepts connections, and holds as many tables as
 * the original. Anything else may mean the original is the only copy.
 */
export async function dropLocaleMoveBackup(name: Namespace): Promise<boolean> {
  const c = await namespaceCluster(name);
  const backup = relocaleBackupName(name);
  if (!(await databaseExists(c, backup))) return false;
  const moved = await dbFacts(c, name);
  if (
    moved === null ||
    moved.provider !== "b" ||
    moved.locale !== DATABASE_LOCALE.builtinLocale ||
    !moved.allowconn
  )
    throw new Error(
      `relocale ${name}: "${name}" is not a moved database on the declared locale; "${backup}" may be the only copy and is kept.`,
    );
  const [a, b] = await Promise.all([
    tableCount(c, backup),
    tableCount(c, name),
  ]);
  if (a !== b)
    throw new Error(
      `relocale ${name}: "${name}" has ${b} tables and the kept original ${a}; kept.`,
    );
  await dropDb(c, backup, `relocale ${name}: drop the kept original`);
  return true;
}

async function tableCount(c: DatabaseCluster, db: string): Promise<number> {
  const pool = await openShortLivedClient(c, db);
  try {
    const r = await queryOne(pool, {
      sql: "SELECT count(*) AS n FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE c.relkind = 'r' AND n.nspname NOT IN ('pg_catalog', 'information_schema')",
      row: z.object({ n: z.coerce.number() }),
    });
    return r.n;
  } finally {
    await pool.end();
  }
}
