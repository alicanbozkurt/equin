/**
 * Fork WAL benchmark — how much write-ahead log does one worktree DB fork cost
 * main's cluster, the fork's first autovacuum included?
 *
 * Manual only; nothing runs this automatically.
 *
 *   ./equin run plugins/database/plugins/admin/e2e/fork-wal-bench.ts [--runs 1] [--settle-max 600]
 *
 * Each run forks main into a scratch database through `./equin db fork` (the
 * real path, as `fork-bench.ts` does), then waits until autovacuum has caught
 * up with every table the fork filled, and drops the scratch database. While it
 * runs, it reads the cluster's WAL every few seconds with `pg_walinspect`
 * (installed in a scratch probe database of its own, dropped at the end) and
 * attributes each record to the database whose blocks it touches — so the
 * number is the fork's own WAL, not whatever else the cluster wrote meanwhile.
 * Read in small windows because a checkpoint may recycle older segments.
 *
 * Reported per run: fork time; WAL attributed to the fork during the fork and
 * during the settle phase (its autovacuum), split by resource manager and into
 * full-page images; the whole cluster's WAL over the same windows; and the
 * checkpoints (timed / requested) that completed meanwhile.
 */

import { CLI_NAME } from "@plugins/framework/plugins/cli/plugins/cli-name/core";
import { randomBytes } from "node:crypto";
import { Client, Pool } from "pg";
import {
  buildConnectionString,
  readDatabaseConfigSync,
} from "@plugins/database/core";
import {
  getWorktreeRoot,
  spawnCaptured,
} from "@plugins/infra/plugins/spawn/core";
import {
  flag,
  numArg,
} from "@plugins/framework/plugins/tooling/plugins/e2e-harness/e2e";
import type { E2eScript } from "@plugins/framework/plugins/tooling/plugins/e2e-harness/core";

export const e2e = {
  kind: "tool",
  target: "none",
  writes: false,
  run: {
    manual: ["heavy", "stateful"],
    why: "Forks main into scratch databases on the shared Postgres cluster and reads its WAL.",
  },
} satisfies E2eScript;

const RUNS = numArg("runs", 1);
/** Longest wait, in seconds, for autovacuum to catch up after a fork. */
const SETTLE_MAX_S = numArg("settle-max", 600);
/**
 * Run one CHECKPOINT once the fork is published, before its first vacuum. A
 * restored page whose first hint-bit pass comes after a checkpoint is logged
 * again as a full-page image (data checksums); on main, where a checkpoint
 * completes every ~2 min, that is the usual case, on a quiet cluster it may not
 * happen within the measurement. This makes the measured case the usual one.
 */
const CHECKPOINT_AFTER_FORK = flag("checkpoint-after-fork");
const WINDOW_MS = 3000;

function connString(database: string): string {
  const config = readDatabaseConfigSync();
  return buildConnectionString(
    {
      host: process.env.PGHOST ?? config.connection.host,
      port: Number(process.env.PGPORT ?? config.connection.port),
      user: process.env.PGUSER ?? config.connection.user,
    },
    database,
  );
}

const mb = (bytes: number): string => `${(bytes / 1024 / 1024).toFixed(1)} MB`;
const secs = (ms: number): string => `${(ms / 1000).toFixed(1)} s`;

/** WAL bytes attributed to one database, by resource manager. */
interface Attributed {
  total: number;
  fpi: number;
  byRmgr: Map<string, { total: number; fpi: number }>;
}

const emptyAttributed = (): Attributed => ({
  total: 0,
  fpi: 0,
  byRmgr: new Map(),
});

/** Per-database WAL accumulated over consecutive windows. */
class WalLedger {
  readonly byDb = new Map<number, Attributed>();
  clusterBytes = 0;

  add(db: number, rmgr: string, total: number, fpi: number): void {
    let a = this.byDb.get(db);
    if (!a) this.byDb.set(db, (a = emptyAttributed()));
    a.total += total;
    a.fpi += fpi;
    const r = a.byRmgr.get(rmgr) ?? { total: 0, fpi: 0 };
    r.total += total;
    r.fpi += fpi;
    a.byRmgr.set(rmgr, r);
  }

  of(db: number): Attributed {
    return this.byDb.get(db) ?? emptyAttributed();
  }
}

interface Checkpoints {
  timed: number;
  requested: number;
}

async function checkpoints(pool: Pool): Promise<Checkpoints> {
  const r = await pool.query<{ timed: string; requested: string }>(
    "SELECT num_timed AS timed, num_requested AS requested FROM pg_stat_checkpointer",
  );
  return {
    timed: Number(r.rows[0]!.timed),
    requested: Number(r.rows[0]!.requested),
  };
}

async function currentLsn(pool: Pool | Client): Promise<string> {
  const r = await pool.query<{ lsn: string }>(
    "SELECT pg_current_wal_flush_lsn()::text AS lsn",
  );
  return r.rows[0]!.lsn;
}

/**
 * Read WAL from `from` to now into `ledger`; returns the new position. A record
 * is attributed to the database of its blocks (it never touches two); one with
 * no block reference (commit, checkpoint) counts toward the cluster only.
 */
async function readWindow(
  probe: Client,
  ledger: WalLedger,
  from: string,
): Promise<string> {
  const to = await currentLsn(probe);
  const span = await probe.query<{ bytes: string }>(
    "SELECT pg_wal_lsn_diff($2::pg_lsn, $1::pg_lsn)::bigint AS bytes",
    [from, to],
  );
  const bytes = Number(span.rows[0]!.bytes);
  if (bytes <= 0) return from;
  ledger.clusterBytes += bytes;
  const rows = await probe.query<{
    db: string;
    rmgr: string;
    total: string;
    fpi: string;
  }>(
    `SELECT db, rmgr, sum(rl)::bigint AS total, sum(fpi)::bigint AS fpi
       FROM (SELECT start_lsn, max(reldatabase) AS db,
                    max(resource_manager || '/' || record_type) AS rmgr,
                    max(record_length) AS rl,
                    sum(coalesce(block_fpi_length, 0)) AS fpi
               FROM pg_get_wal_block_info($1::pg_lsn, $2::pg_lsn, false)
              GROUP BY start_lsn) r
      GROUP BY 1, 2`,
    [from, to],
  );
  for (const r of rows.rows) {
    ledger.add(Number(r.db), r.rmgr, Number(r.total), Number(r.fpi));
  }
  return to;
}

function printAttributed(label: string, a: Attributed): void {
  console.log(`  ${label}: ${mb(a.total)} (full-page images ${mb(a.fpi)})`);
  const top = [...a.byRmgr.entries()]
    .sort((x, y) => y[1].total - x[1].total)
    .slice(0, 8);
  for (const [rmgr, v] of top) {
    console.log(
      `    ${rmgr.padEnd(32)} ${mb(v.total).padStart(10)}  fpi ${mb(v.fpi)}`,
    );
  }
}

/** Tables autovacuum still owes a pass to (insert or dead-tuple threshold). */
async function owedVacuums(target: string): Promise<number> {
  const pool = new Pool({ connectionString: connString(target), max: 1 });
  try {
    const r = await pool.query<{ owed: string }>(
      `SELECT count(*)::bigint AS owed
         FROM pg_stat_user_tables s
        WHERE s.n_ins_since_vacuum >
                current_setting('autovacuum_vacuum_insert_threshold')::float8
              + current_setting('autovacuum_vacuum_insert_scale_factor')::float8
                * greatest(s.n_live_tup, 0)
           OR s.n_dead_tup >
                current_setting('autovacuum_vacuum_threshold')::float8
              + current_setting('autovacuum_vacuum_scale_factor')::float8
                * greatest(s.n_live_tup, 0)`,
    );
    return Number(r.rows[0]!.owed);
  } finally {
    await pool.end();
  }
}

async function oneRun(
  i: number,
  root: string,
  admin: Pool,
  probe: Client,
): Promise<void> {
  const target = `forkwal_${randomBytes(4).toString("hex")}`;
  console.log(`\nrun ${i}/${RUNS}: forking main → "${target}"...`);
  const forkLedger = new WalLedger();
  const settleLedger = new WalLedger();
  try {
    const chk0 = await checkpoints(admin);
    let pos = await currentLsn(probe);
    const started = performance.now();
    let done = false;
    const fork = spawnCaptured([`./${CLI_NAME}`, "db", "fork", target], {
      cwd: root,
      unbounded:
        "the fork's own duration and WAL are what is measured; a ceiling would truncate it",
    }).finally(() => {
      done = true;
    });
    while (!done) {
      await Bun.sleep(WINDOW_MS);
      pos = await readWindow(probe, forkLedger, pos);
    }
    const result = await fork;
    const forkMs = performance.now() - started;
    pos = await readWindow(probe, forkLedger, pos);
    if (result.exitCode !== 0) {
      throw new Error(
        `./equin db fork ${target} exited ${result.exitCode}\n${result.stderr.trim() || result.stdout.trim()}`,
      );
    }
    if (CHECKPOINT_AFTER_FORK) await admin.query("CHECKPOINT");
    const chk1 = await checkpoints(admin);
    const oid = Number(
      (
        await admin.query<{ oid: string }>(
          "SELECT oid FROM pg_database WHERE datname = $1",
          [target],
        )
      ).rows[0]!.oid,
    );

    // Settle: until autovacuum owes the fork nothing, then one more minute
    // (a naptime) so a pass already started is counted whole.
    const settleStart = performance.now();
    let caughtUpAt: number | undefined;
    for (;;) {
      await Bun.sleep(WINDOW_MS);
      pos = await readWindow(probe, settleLedger, pos);
      const elapsed = performance.now() - settleStart;
      if (caughtUpAt === undefined && (await owedVacuums(target)) === 0) {
        caughtUpAt = elapsed;
      }
      if (caughtUpAt !== undefined && elapsed - caughtUpAt > 60_000) break;
      if (elapsed > SETTLE_MAX_S * 1000) {
        console.log(
          `  autovacuum still owed passes after ${SETTLE_MAX_S} s; stopping there`,
        );
        break;
      }
    }
    const settleMs = performance.now() - settleStart;
    const chk2 = await checkpoints(admin);
    const size = await admin.query<{ bytes: string }>(
      "SELECT pg_database_size($1)::bigint AS bytes",
      [target],
    );

    const f = forkLedger.of(oid);
    const s = settleLedger.of(oid);
    console.log(
      `  fork time ${secs(forkMs)}, database ${mb(Number(size.rows[0]!.bytes))}`,
    );
    printAttributed("WAL of the fork, during the fork", f);
    console.log(
      `    (whole cluster in the same window: ${mb(forkLedger.clusterBytes)})`,
    );
    printAttributed(
      `WAL of the fork, settle phase (${secs(settleMs)}; autovacuum caught up ${caughtUpAt === undefined ? "never" : `at ${secs(caughtUpAt)}`})`,
      s,
    );
    console.log(
      `    (whole cluster in the same window: ${mb(settleLedger.clusterBytes)})`,
    );
    console.log(`  WAL of the fork, total: ${mb(f.total + s.total)}`);
    console.log(
      `  checkpoints completed during the fork: ${chk1.timed - chk0.timed} timed, ${chk1.requested - chk0.requested} requested; during settle: ${chk2.timed - chk1.timed} timed, ${chk2.requested - chk1.requested} requested`,
    );
  } finally {
    await admin.query(`DROP DATABASE IF EXISTS "${target}" WITH (FORCE)`);
  }
}

async function main(): Promise<void> {
  if (RUNS < 1) throw new Error(`--runs must be at least 1, got ${RUNS}`);
  const root = await getWorktreeRoot();
  const admin = new Pool({ connectionString: connString("postgres"), max: 1 });
  const probeName = `forkwal_probe_${randomBytes(4).toString("hex")}`;
  await admin.query(`CREATE DATABASE "${probeName}"`);
  const probe = new Client({ connectionString: connString(probeName) });
  await probe.connect();
  try {
    await probe.query("CREATE EXTENSION pg_walinspect");
    // A TEMPORARY slot: it keeps every WAL segment from now on (a checkpoint
    // would otherwise recycle one before its window is read) and Postgres
    // drops it when this session ends, however the script ends.
    await probe.query(
      "SELECT pg_create_physical_replication_slot($1, true, true)",
      [probeName],
    );
    for (let i = 1; i <= RUNS; i++) await oneRun(i, root, admin, probe);
  } finally {
    await probe.end();
    await admin.query(`DROP DATABASE IF EXISTS "${probeName}" WITH (FORCE)`);
    await admin.end();
  }
}

await main();
