#!/usr/bin/env bun
/**
 * Embedded Postgres lifecycle script. Invoked by the gateway's generic
 * service supervisor via the "start" command in database.json.
 *
 * Handles: the lifecycle lock, the cluster pointer (`postgres/current`),
 * binary resolution by the CLUSTER's major (main's install in the deps cache,
 * never the checkout's node_modules), the major-version guard, dylib symlinks,
 * reattach detection, initdb, stale pidfile cleanup, pg_ctl start, the base
 * database and the cluster-wide session settings.
 *
 * Postgres writes its own log, through its logging collector, into
 * `PG_LOG_FILE` (the gateway's service channel): never through a process
 * outside the cluster, which could die under it (`clusterLogSettings`). The
 * gateway's watchdog bounds the file; past the bound it moves it into the
 * channel's backups and runs this script with `--reopen-log`, which asks the
 * cluster for a fresh file (`pg_rotate_logfile()`) and starts nothing.
 *
 * One script, two clusters (`--cluster durable|scratch`, `database/embedded`'s
 * `DatabaseCluster`; absent = durable): the same lifecycle over each one's
 * layout (`pgClusterLayout`). The scratch cluster differs in four ways — its
 * server settings are crash-unsafe (`scratchServerSettings`), it holds no base
 * database, it runs only the major main declares, and its start wipes it
 * (`scratchWipe`) after an OS crash or a major change instead of trusting it.
 *
 * Exits 0 on success (PG is running, or its log reopened), non-zero on failure.
 */
import {
  envName,
  readEnv,
} from "@plugins/infra/plugins/launcher/plugins/env-names/core";
import {
  isReopenLogRun,
  serviceLogTarget,
} from "@plugins/infra/plugins/launcher/plugins/gateway-logs/core";
import { adoptFd } from "@plugins/packages/plugins/owned-fd/core";
import { adoptLegacyLogSync } from "@plugins/infra/plugins/launcher/plugins/gateway-logs/data-dirs";
import { mkdirSync, renameSync, rmSync } from "node:fs";
import {
  existsSync,
  readdirSync,
  readFileSync,
  statSync,
} from "@plugins/packages/plugins/timed-fs/core";
import { dirname, join, resolve } from "node:path";
import { spawn, spawnSync } from "node:child_process";
import type { Client } from "pg";
import { z } from "zod";
import { queryRows } from "@plugins/database/plugins/sql-rows/core";
import {
  buildConnectionString,
  createDatabaseSql,
  INITDB_LOCALE_ARGS,
} from "@plugins/database/core";
import { createDbClient } from "@plugins/database/plugins/connection/server";
import {
  judgePidFile,
  psProbeArgv,
  readPsProbe,
  type PidFileHolder,
  type PidFileRead,
} from "@plugins/packages/plugins/pid-file-holder/core";
import {
  PG_USER,
  PG_BASE_DATABASE,
  PG_MAJOR,
  adoptClusterPointer,
  CLUSTER_POINTER,
  clusterFromArgv,
  pgClusterLayout,
  scratchServerSettings,
  scratchWipe,
  applyClusterSettings,
  dataDirName,
  lifecycleLockBusyMessage,
  postmasterPidFileOf,
  readClusterMajor,
  takeClusterLifecycleLock,
  writeClusterPointer,
  clusterLogSettings,
  clusterServerSettings,
  pendingServerSettings,
  ensureSymlinks,
  serverMajor,
} from "../shared";

import { totalmem, uptime } from "node:os";
import { wallNow } from "@plugins/packages/plugins/deadline/core";

/** The cluster this run starts (`--cluster`), and where it lives. */
const LAYOUT = pgClusterLayout(clusterFromArgv(process.argv));
const PG_DIR = LAYOUT.dir;
const PG_SOCKET_DIR = LAYOUT.socketDir;
const PG_PORT = LAYOUT.port;
const PG_LOG_FILE = LAYOUT.logFile;
const SCRATCH = LAYOUT.cluster === "scratch";
/** The scratch postmaster is a daemon of its own on the same binaries (its own holds). */
const DAEMON_INSTANCE = SCRATCH ? "scratch" : undefined;

/**
 * This machine's postmaster-start settings for the cluster (`max_connections`,
 * `shared_buffers`, and the scratch cluster's crash-unsafe ones) and where the
 * cluster writes its log.
 */
const SERVER_SETTINGS = {
  ...(SCRATCH
    ? scratchServerSettings(totalmem())
    : clusterServerSettings(totalmem())),
  ...clusterLogSettings(PG_LOG_FILE),
};

/**
 * One `-c name=value` of pg_ctl's `-o`, which pg_ctl hands to `/bin/sh`: the
 * value single-quoted, so a path with a space (a packaged install's app-data
 * root) stays one argument.
 */
function postgresOption(name: string, value: string): string {
  return `-c ${name}='${value.replaceAll("'", `'\\''`)}'`;
}

const READY_TIMEOUT_SEC = 30;

/**
 * The cluster this start brings up, resolved once (under the lifecycle lock)
 * from its pointer: the live `data-pg<N>` and the major on its disk — or, for
 * a machine with no cluster yet, the dir `initdb` makes for the declared
 * major. Everything below takes it, never a path frozen at import.
 */
interface Cluster {
  dataDir: string;
  pidFile: string;
  /** The major the binaries must be: the data dir's, or `PG_MAJOR` for a new one. */
  major: number;
}

// ─── run user ────────────────────────────────────────────────

/**
 * Refuse to run as root, at the boundary and by name.
 *
 * `initdb` and `postgres` both refuse uid 0 themselves, so the run user has
 * always been load-bearing — but that refusal arrives as Postgres's own message
 * from deep inside a `spawnSync`, several layers below whoever chose the user,
 * and it says nothing about what the right user *is*. This check exists so the
 * failure names the concept instead: a deployment runs as its derived service
 * user, never root, and there is no field anywhere to set it to root.
 */
function assertNotRoot(): void {
  if (process.getuid?.() !== 0) return;
  throw new Error(
    [
      "pg: refusing to run as root (uid 0).",
      "",
      "Postgres will not initdb or start as root, so the whole stack must run as an",
      "unprivileged user. A deployed composition runs as the service user converge",
      "derives from its name (`svc-<composition>`, applied by the systemd unit's",
      "`User=` line); in dev it runs as you.",
      "",
      "If you got here via sudo, drop it. If via a systemd unit, that unit is missing",
      "its `User=`.",
    ].join("\n"),
  );
}

// ─── binary resolution ──────────────────────────────────────

/**
 * Run `start` on the server binaries of the CLUSTER's major — never the
 * checkout's `node_modules`, which a `bun install` rewrites under a running
 * postmaster (and whose next restart would then silently run a new version).
 *
 * - A packaged release names its vendored trees: `PG_BIN_DIR` (its major),
 *   `PG_PREV_BIN_DIR` (the one before, for a cluster not upgraded yet).
 * - A cluster of the declared major: the install main declares
 *   (`postgres-binaries`, see `daemon-binaries.ts`), falling back to the last
 *   one a start succeeded on.
 * - A cluster one major behind (main declared a new one; the data is not
 *   upgraded yet): the previous-major binaries main also declares
 *   (`postgres-binaries-previous`, see `daemon-binaries.ts`), with the same
 *   fallback.
 */
async function runOnBinaries(
  clusterMajor: number,
  start: (binDir: string) => Promise<void>,
): Promise<void> {
  const override = vendoredBinDir(clusterMajor);
  if (override !== null) {
    if (!existsSync(override.dir)) {
      throw new Error(
        `pg: ${envName(override.key)} set to ${override.dir} but that directory does not exist`,
      );
    }
    if (override.key === "PG_PREV_BIN_DIR") {
      console.log(
        `pg: cluster on PostgreSQL ${clusterMajor}, upgrade to ${PG_MAJOR} pending (the release's previous-major binaries)`,
      );
    }
    await start(override.dir);
    return;
  }
  if (clusterMajor === PG_MAJOR) {
    const { startOnDeclaredBinaries } = await import("./daemon-binaries");
    await startOnDeclaredBinaries(start, DAEMON_INSTANCE);
    return;
  }
  if (clusterMajor === PG_MAJOR - 1) {
    console.log(
      `pg: cluster on PostgreSQL ${clusterMajor}, upgrade to ${PG_MAJOR} pending`,
    );
    const { startOnPreviousBinaries } = await import("./daemon-binaries");
    await startOnPreviousBinaries(start);
    return;
  }
  throw new Error(
    `pg: the cluster is PostgreSQL ${clusterMajor}, but main declares the binaries of PostgreSQL ${PG_MAJOR}` +
      (clusterMajor < PG_MAJOR
        ? ` (and at most ${PG_MAJOR - 1} for an upgrade still to run)`
        : "") +
      `: nothing here can start it. ` +
      (clusterMajor < PG_MAJOR
        ? `Upgrade its data by hand (pg_upgrade from PostgreSQL ${clusterMajor} binaries into a data-pg${PG_MAJOR} beside it, then point ${join(PG_DIR, "current")} at it), or start it on PostgreSQL ${clusterMajor} binaries via ${envName("PG_BIN_DIR")}.`
        : `Main went back a major: declare PostgreSQL ${clusterMajor} binaries again.`),
  );
}

/**
 * A release's vendored tree for a cluster of `clusterMajor`, or null off a
 * release. `PG_BIN_DIR` holds the release's own major; a cluster one behind
 * (its upgrade failed or is blocked, or has not run yet) starts on
 * `PG_PREV_BIN_DIR` when the release vendors it. Any other pairing names
 * `PG_BIN_DIR`, whose major check refuses it loudly.
 */
function vendoredBinDir(
  clusterMajor: number,
): { key: "PG_BIN_DIR" | "PG_PREV_BIN_DIR"; dir: string } | null {
  const current = readEnv("PG_BIN_DIR");
  if (!current) return null;
  const previous = readEnv("PG_PREV_BIN_DIR");
  if (previous && clusterMajor === PG_MAJOR - 1) {
    return { key: "PG_PREV_BIN_DIR", dir: previous };
  }
  return { key: "PG_BIN_DIR", dir: current };
}

/** A reattach: the binaries the live postmaster runs become the fallback (none on a release). */
async function markReattachedGood(clusterMajor: number): Promise<void> {
  if (readEnv("PG_BIN_DIR")) return;
  const { markReattachedBinariesGood } = await import("./daemon-binaries");
  await markReattachedBinariesGood(clusterMajor, DAEMON_INSTANCE);
}

// ─── major version ──────────────────────────────────────────

/**
 * Refuse binaries whose major is not the cluster's, before anything starts. A
 * data dir is only ever read by the major that wrote it: Postgres itself
 * refuses one from another major, but only after `pg_ctl` has run, in words
 * about "database files" that do not say a binary moved. The cluster's major
 * is its data dir's (`PG_VERSION`, through the pointer), so binaries of a newly
 * declared major never initdb an EMPTY cluster beside the real one: a major
 * upgrade is a deliberate migration that moves the pointer.
 */
async function assertBinariesMajor(
  binDir: string,
  cluster: Cluster,
): Promise<void> {
  const major = await serverMajor(binDir);
  if (major !== cluster.major) {
    throw new Error(
      `pg: the server binaries at ${binDir} are PostgreSQL ${major}, but this cluster is PostgreSQL ${cluster.major} (${cluster.dataDir}). ` +
        `A data dir opens only with the major that wrote it; moving it to another is a data migration (pg_upgrade), which nothing does on its own — not starting.`,
    );
  }
}

// ─── who holds postmaster.pid ───────────────────────────────

/**
 * Who holds the cluster's lock file, judged by the pid it names
 * (`packages/pid-file-holder`) — never by dialing the socket.
 *
 * A dial fails for a postmaster that is alive but slow (host load, a full
 * accept backlog, an unlinked socket file) — exactly when the gateway's
 * watchdog re-runs this script — and reading that as "crashed" deleted the
 * live postmaster's lock file, which Postgres re-checks about once a minute
 * and answers with an immediate shutdown. The pid cannot be slow: the
 * postmaster this script starts runs as this user with `-D <its data dir>` on
 * its command line, so that process is the cluster; no such process (or
 * another user's) is a stale file; any other process of ours is refused,
 * never resolved by deleting.
 */
function postmasterHolder(
  cluster: Cluster,
  file: PidFileRead | null,
): PidFileHolder {
  return judgePidFile(file, {
    uid: process.getuid!(),
    executable: "postgres",
    argvMarker: cluster.dataDir,
    probe: (pid) => {
      const [cmd, ...args] = psProbeArgv(pid);
      const ps = spawnSync(cmd!, args, { encoding: "utf8" });
      if (ps.error) throw ps.error;
      return readPsProbe(pid, ps, Date.now());
    },
  });
}

/** The lock file's text and mtime (stat after the read, so the mtime is never older than the text), or null when there is none. */
function readPidFile(cluster: Cluster): PidFileRead | null {
  try {
    const text = readFileSync(cluster.pidFile, "utf-8");
    return { text, mtimeMs: statSync(cluster.pidFile).mtimeMs };
  } catch (err: any) {
    if (err.code === "ENOENT") return null;
    throw err;
  }
}

/**
 * The socket dir a live postmaster listens in, as its lock file records it: line
 * 5 of `postmaster.pid` (Postgres's LOCK_FILE_LINE_SOCKET_DIR), written once the
 * socket exists — empty before that, which is "not known yet", not a mismatch.
 */
function postmasterSocketDir(text: string): string | null {
  const line = text.split("\n")[4]?.trim() ?? "";
  return line === "" ? null : line;
}

/**
 * Refuse to reattach to a postmaster that listens somewhere this start does not.
 *
 * Reattaching means "the cluster is up; everyone keeps reaching it at
 * PG_SOCKET_DIR". A release launch mints that dir per boot (`/tmp/sgs-…`), so
 * a postmaster another launch started listens in ITS dir, and every connect
 * through ours is `ENOENT` — the website box's second gateway, 2026-11-14,
 * failed exactly so, on a message naming a socket that never existed. Say what
 * is actually true instead: the cluster belongs to another host generation.
 */
function assertReattachable(
  cluster: Cluster,
  pid: number,
  judged: PidFileRead,
): void {
  const listening = postmasterSocketDir(judged.text);
  if (listening === null || resolve(listening) === resolve(PG_SOCKET_DIR)) {
    return;
  }
  throw new Error(
    `pg: embedded PG is already running (pid ${pid}) for ${cluster.dataDir}, but listening in ${listening}, not in this start's ${PG_SOCKET_DIR}: ` +
      `another launch owns this cluster (a second host started on the same data root). Not reattaching — nothing here could reach it.`,
  );
}

/**
 * Remove a lock file judged stale — only if it still says what was judged,
 * so a postmaster that took the lock since is never the one unlinked.
 */
function removeStalePidFile(
  cluster: Cluster,
  holder: PidFileHolder & { kind: "stale" },
  judged: PidFileRead,
): void {
  const now = readPidFile(cluster);
  if (now?.text !== judged.text || now.mtimeMs !== judged.mtimeMs) {
    throw new Error(
      `pg: ${cluster.pidFile} changed while it was judged stale (${holder.why}); not removing it — re-run the start`,
    );
  }
  console.log(`pg: removing stale postmaster.pid (${holder.why})`);
  rmSync(cluster.pidFile, { force: true });
}

// ─── data dir checks ────────────────────────────────────────

async function dataDirValid(cluster: Cluster): Promise<boolean> {
  return (await readClusterMajor(cluster.dataDir)) !== null;
}

// ─── postmaster start ───────────────────────────────────────

/**
 * Where the postmaster's stdout/stderr go until its logging collector takes
 * them over (the first lines of a start, and a start that fails before it):
 * `pg_ctl -l` appends them to the same `PG_LOG_FILE` the collector then
 * appends to. A fresh start moves the pre-relay log file into its rotation.
 */
function preparePostmasterLog(): void {
  const legacy = LAYOUT.legacyLogFile;
  if (legacy !== null) {
    const adopted = adoptLegacyLogSync(legacy, PG_LOG_FILE);
    if (adopted.kind === "moved")
      console.log(`pg: moved ${legacy} to ${adopted.to}`);
    if (adopted.kind === "slots-full")
      console.log(
        `pg: left ${legacy} in place: every backup slot of ${PG_LOG_FILE} is taken`,
      );
  }
  mkdirSync(dirname(PG_LOG_FILE), { recursive: true });
}

/**
 * After a failed `pg_ctl start`: stop a postmaster that came up anyway (its
 * `-t` ran out while it was still starting), with the same binaries. A start
 * that throws leaves nothing running, so the fallback on the previous
 * binaries (`infra/deps` startDaemonDep) never meets a postmaster of the
 * failed ones. One that will not stop fails loudly, naming it.
 */
function stopLeftoverPostmaster(binDir: string, cluster: Cluster): void {
  const holder = postmasterHolder(cluster, readPidFile(cluster));
  if (holder.kind !== "live") return;
  console.log(
    `pg: stopping the postmaster (pid ${holder.pid}) the failed start left running`,
  );
  spawnSync(
    join(binDir, "pg_ctl"),
    [
      "stop",
      "-D",
      cluster.dataDir,
      "-m",
      "fast",
      "-w",
      "-t",
      String(READY_TIMEOUT_SEC),
    ],
    { stdio: "pipe" },
  );
  const after = postmasterHolder(cluster, readPidFile(cluster));
  if (after.kind === "live") {
    throw new Error(
      `pg: a failed start left a postmaster (pid ${after.pid}) that did not stop — not starting another`,
    );
  }
}

/**
 * Bring the postmaster up: initdb on a fresh (or half-written) data dir, then
 * `pg_ctl start`. Only reached when no postmaster holds the lock file
 * (`postmasterHolder`: absent, or a stale one already removed).
 */
async function startPostmaster(
  binDir: string,
  cluster: Cluster,
): Promise<void> {
  // No cluster yet. A dir already there is an interrupted initdb (the pointer
  // names only a complete cluster, and resolving it refuses any other) — nuke
  // and redo.
  if (!(await dataDirValid(cluster))) {
    if (existsSync(cluster.dataDir)) {
      console.log(
        "pg: data dir partial (no PG_VERSION); cleaning and re-initdb",
      );
      rmSync(cluster.dataDir, { recursive: true, force: true });
    }
    mkdirSync(PG_DIR, { recursive: true });
    mkdirSync(PG_SOCKET_DIR, { recursive: true, mode: 0o700 });
    console.log(`pg: running initdb (dataDir=${cluster.dataDir})`);
    const result = spawnSync(
      join(binDir, "initdb"),
      [
        "-D",
        cluster.dataDir,
        "-U",
        PG_USER,
        "-A",
        "trust",
        ...INITDB_LOCALE_ARGS,
      ],
      { stdio: "pipe" },
    );
    if (result.status !== 0) {
      // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- runtime guard; SpawnSyncReturns fields may be null
      const out = result.stderr?.toString() || result.stdout?.toString() || "";
      throw new Error(`initdb failed: ${out}`);
    }
    // The cluster exists now: point at it.
    await writeClusterPointer(PG_DIR, cluster.dataDir);
  }

  // pg_ctl start -w: forks PG, waits for readiness, then exits. All traffic
  // stays on the Unix socket (-k/-p); `listen_addresses=''` binds NO TCP port,
  // so a self-contained release's PG never collides with the dev cluster's
  // 5433, another release's, or another preview's. The GUC is
  // postmaster-start-only, so it takes effect only on a full cluster (re)start.
  // PGHOST/PGPORT/PGUSER in env so pg_ctl's -w probe finds the socket.
  console.log(`pg: starting (socket=${PG_SOCKET_DIR}, port=${PG_PORT})`);
  const result = spawnSync(
    join(binDir, "pg_ctl"),
    [
      "start",
      "-D",
      cluster.dataDir,
      "-l",
      PG_LOG_FILE,
      "-o",
      [
        `-k ${PG_SOCKET_DIR} -p ${PG_PORT}`,
        ...Object.entries(SERVER_SETTINGS).map(([k, v]) =>
          postgresOption(k, v),
        ),
        `-c listen_addresses=''`,
      ].join(" "),
      "-w",
      "-t",
      String(READY_TIMEOUT_SEC),
    ],
    {
      stdio: ["ignore", "pipe", "pipe"],
      env: {
        ...process.env,
        PGHOST: PG_SOCKET_DIR,
        PGPORT: String(PG_PORT),
        PGUSER: PG_USER,
      },
    },
  );
  if (result.status !== 0) {
    // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- runtime guard; SpawnSyncReturns fields may be null
    const out = result.stderr?.toString() || result.stdout?.toString() || "";
    // `-t` ran out with the postmaster maybe still coming up: stop it, so a
    // fallback start on other binaries finds no postmaster.
    stopLeftoverPostmaster(binDir, cluster);
    throw new Error(`pg_ctl start failed: ${out} (see ${PG_LOG_FILE})`);
  }
}

/**
 * Create the base database if the cluster does not have it.
 *
 * Starting the cluster and minting its base database are one act. Every other
 * database in the app is a copy of this one — a worktree's fork, a served
 * composition's — so a cluster without it is a cluster nothing can be built on,
 * and until now nothing anywhere created it: a fresh clone's first build waited
 * 60s for a fork of a database that did not exist.
 *
 * Empty is correct. The schema is not this script's business; the first backend
 * to boot against the database runs the migrations, exactly as it already does
 * for every composition database and for a packaged release's own.
 *
 * Runs on EVERY start, reattach included, so a dropped base database heals on
 * the next gateway start instead of becoming the same wall a week later.
 *
 * The bundled binaries are `initdb`, `pg_ctl` and `postgres` only — no `psql`,
 * no `createdb` — so this goes over the cluster's own socket with `pg`, which
 * `bun build --compile` bundles into the release `pg-start` binary the same way
 * it already does for the compiled backend and launcher.
 */
async function ensureBaseDatabase(client: Client): Promise<void> {
  const existing = await client.query(
    "SELECT 1 FROM pg_database WHERE datname = $1",
    [PG_BASE_DATABASE],
  );
  if ((existing.rowCount ?? 0) > 0) return;

  console.log(`pg: creating base database "${PG_BASE_DATABASE}"`);
  try {
    await client.query(createDatabaseSql(PG_BASE_DATABASE));
  } catch (err: any) {
    // 42P04 duplicate_database: another starter won the race between the
    // SELECT above and this CREATE. That is the one tolerated error — the
    // database exists, which is all this function promised. Anything else
    // propagates and takes the script's exit code with it.
    if (err.code !== "42P04") throw err;
  }
}

/** A deadline-bearing session on the cluster's own socket, as its superuser. */
function clusterClient(): Client {
  return createDbClient({
    name: "cluster-start",
    connectionString: buildConnectionString(
      { host: PG_SOCKET_DIR, port: PG_PORT, user: PG_USER },
      "postgres",
    ),
  });
}

/**
 * Bring the cluster up to the state every database relies on: the base
 * database exists, and the cluster-wide session settings are in force
 * (`applyClusterSettings` — one writer per cluster start, never one per
 * backend boot). Over the cluster's own socket, as its superuser.
 */
async function ensureClusterState(): Promise<void> {
  // A deadline-bearing client (`database/connection`): its connect and every
  // query give up after 60 s with no reply, closing the connection, and this
  // script exits non-zero naming the call. A bare `pg.Client` waits forever,
  // and the reattach check above only asks whether the lock file's pid is a
  // live postmaster — which it is for one that is alive but not answering
  // (wedged, stopped) — so this connect was the start command's one unbounded wait:
  // the gateway's watchdog runs this script to completion, and a start that
  // never exits left the service down, unwatched and unreported.
  const client = clusterClient();
  await client.connect();
  try {
    // The scratch cluster holds only copies: nothing is minted from it.
    if (!SCRATCH) await ensureBaseDatabase(client);
    for (const s of await applyClusterSettings(client)) {
      console.log(
        `pg: ${s.name} left as it is: this Postgres build does not offer '${s.value}' (it offers ${s.offered.join(", ")})`,
      );
    }
    // A reattached cluster keeps the server settings it started with: say
    // which differ, so a changed value is not mistaken for an applied one.
    for (const p of await pendingServerSettings(client, SERVER_SETTINGS)) {
      console.log(
        `pg: ${p.name} is ${p.running}, wanted ${p.wanted} — takes effect on the cluster's next restart`,
      );
    }
  } finally {
    // Block form, not `eslint-disable-next-line`: a disable/enable PAIR is a
    // line RANGE and survives the format pass reflowing the line under it.
    /* eslint-disable promise-safety/no-bare-catch -- best-effort teardown of a client whose work is already done: a close error here could only mask the real failure we are propagating out of the try */
    try {
      await client.end();
    } catch {}
    /* eslint-enable promise-safety/no-bare-catch */
  }
}

// ─── main lifecycle ─────────────────────────────────────────

/**
 * Start a postmaster where none runs. Only here are the binaries resolved: a
 * reattach runs nothing, so it needs no binaries and never depends on what
 * main declares to keep a healthy cluster. Main's binaries are tried first;
 * a start that fails on them runs again on the last binaries that started.
 */
async function freshStart(cluster: Cluster): Promise<void> {
  preparePostmasterLog();
  await runOnBinaries(cluster.major, async (binDir) => {
    await ensureSymlinks(binDir);
    await assertBinariesMajor(binDir, cluster);
    await startPostmaster(binDir, cluster);
  });
}

/**
 * `--reopen-log`: the gateway moved `PG_LOG_FILE` into its backups; the
 * logging collector opens a fresh one. A cluster started without the
 * collector (before 2026-11-30) cannot: said, naming the cure, never
 * ignored — its log would otherwise grow in the backup unbounded.
 */
async function reopenLog(): Promise<void> {
  const client = clusterClient();
  await client.connect();
  try {
    const [row] = await queryRows(client, {
      sql: "SELECT pg_rotate_logfile() AS rotated",
      row: z.object({ rotated: z.boolean() }),
    });
    if (row?.rotated !== true) {
      throw new Error(
        "pg: the cluster's logging collector is not running (started before it was turned on); its log reopens once the cluster restarts",
      );
    }
  } finally {
    /* eslint-disable promise-safety/no-bare-catch -- best-effort teardown of a client whose work is already done: a close error here could only mask the real failure we are propagating out of the try */
    try {
      await client.end();
    } catch {}
    /* eslint-enable promise-safety/no-bare-catch */
  }
  console.log(`pg: reopened ${PG_LOG_FILE}`);
}

async function main(): Promise<void> {
  // First, before any binary resolution, any mkdir, and any spawn: nothing
  // below this line is legal as root.
  assertNotRoot();

  // The gateway's log relay is not used: the cluster writes its own log
  // (clusterLogSettings). An older gateway still hands one: let it go, so the
  // relay reads EOF and exits.
  const relay = serviceLogTarget(process.argv);
  if (relay.kind === "relay") adoptFd(relay.fd).close();

  if (isReopenLogRun(process.argv)) {
    await reopenLog();
    return;
  }

  // One lifecycle owner at a time: a start never runs beside another, nor
  // beside a major upgrade swapping the data dir. Non-blocking — a held lock
  // fails this start at once, naming the holder, instead of waiting inside the
  // gateway's bounded start command. Held until this process exits.
  const lock = await takeClusterLifecycleLock(PG_DIR, "a start of the cluster");
  if (lock.kind === "busy")
    throw new Error(lifecycleLockBusyMessage(lock.holder));

  let cluster = await resolveCluster();

  // Reattach: PG is already running, so there is no cluster to start — but we
  // still fall through to the base-database and settings checks below, whose
  // deadline-bearing session is what says a live postmaster is not answering.
  let judged = readPidFile(cluster);
  let holder = postmasterHolder(cluster, judged);
  if (SCRATCH && holder.kind !== "live") {
    removeWipedLeftovers();
    const decided = scratchWipe({
      major: (await dataDirValid(cluster)) ? cluster.major : null,
      declaredMajor: PG_MAJOR,
      // Any pidfile no live postmaster of this cluster holds: stale, or one
      // naming a pid another process reuses since the reboot (foreign), or
      // half-written (unreadable) — older than the boot, none of them can be
      // a postmaster running now.
      stalePidFileMtimeMs: judged === null ? null : judged.mtimeMs,
      // The OS's boot instant, against a file's mtime: both wall instants.
      bootedAtMs: wallNow("external") - uptime() * 1000,
    });
    if (decided.wipe) {
      wipeScratchCluster(cluster, decided.reason);
      cluster = await resolveCluster();
      judged = readPidFile(cluster);
      holder = postmasterHolder(cluster, judged);
    }
  }
  switch (holder.kind) {
    case "live":
      assertReattachable(cluster, holder.pid, judged!);
      console.log(
        `pg: embedded PG already running (pid ${holder.pid}); reattaching`,
      );
      await markReattachedGood(cluster.major);
      break;
    case "absent":
      await freshStart(cluster);
      break;
    case "stale":
      removeStalePidFile(cluster, holder, judged!);
      await freshStart(cluster);
      break;
    case "foreign":
      throw new Error(
        `pg: ${cluster.pidFile} names pid ${holder.pid}, a process of yours that is not this cluster's postmaster (${holder.args}); not removing it. If no postgres runs for ${cluster.dataDir}, remove the file and re-run the start`,
      );
    case "unreadable":
      throw new Error(
        `pg: ${cluster.pidFile} names no pid (${JSON.stringify(holder.text.slice(0, 80))}): a postmaster may be starting right now; not removing it. If no postgres runs for ${cluster.dataDir}, remove the file and re-run the start`,
      );
  }

  await ensureClusterState();
  await lock.release();

  console.log("pg: embedded PG ready");
}

// ─── the scratch cluster's wipe ─────────────────────────────

/** What a wiped data dir is renamed to, beside the live one, until it is deleted. */
const WIPED_PREFIX = "wiped-";

/**
 * Throw the scratch cluster's data away (`scratchWipe` said why): the data dir
 * is renamed aside and the pointer removed, so the start goes on as on a
 * machine with no cluster (initdb of the declared major), then the renamed
 * dir is deleted in the background — gigabytes of copies, which the start
 * command's bound must not wait on. Every worktree's database and the test
 * pool are gone with it: a worktree re-forks from main.
 */
function wipeScratchCluster(cluster: Cluster, reason: string): void {
  console.log(`pg: wiping the scratch cluster: ${reason}`);
  const aside = join(PG_DIR, `${WIPED_PREFIX}${Date.now()}`);
  // The pointer first: a start cut short between the two then finds a data
  // dir and no pointer (adopted again, wiped again), never a pointer naming a
  // dir that is gone (refused loudly on every later start).
  rmSync(join(PG_DIR, CLUSTER_POINTER), { force: true });
  renameSync(cluster.dataDir, aside);
  deleteInBackground(aside);
}

/** Delete what an earlier wipe left (its background delete cut short). */
function removeWipedLeftovers(): void {
  for (const name of readdirOrEmpty(PG_DIR)) {
    if (name.startsWith(WIPED_PREFIX)) deleteInBackground(join(PG_DIR, name));
  }
}

function readdirOrEmpty(dir: string): string[] {
  try {
    return readdirSync(dir);
  } catch (err: any) {
    if (err.code === "ENOENT") return [];
    throw err;
  }
}

/** `rm -rf dir` in a process of its own session, outliving this script. */
function deleteInBackground(dir: string): void {
  console.log(`pg: deleting ${dir} in the background`);
  spawn("rm", ["-rf", dir], { detached: true, stdio: "ignore" }).unref();
}

/**
 * The cluster to start, read through its pointer — written first for an
 * install from before the pointer (its only `data-pg<N>`). No cluster at all
 * is a new one of the declared major, its pointer written once initdb made it.
 */
async function resolveCluster(): Promise<Cluster> {
  const { cluster: found, adopted } = await adoptClusterPointer(PG_DIR);
  if (found.kind === "cluster" && adopted) {
    console.log(
      `pg: ${join(PG_DIR, "current")} now names ${found.dataDir} (PostgreSQL ${found.major})`,
    );
  }
  const dataDir =
    found.kind === "cluster"
      ? found.dataDir
      : join(PG_DIR, dataDirName(PG_MAJOR));
  return {
    dataDir,
    pidFile: postmasterPidFileOf(dataDir),
    major: found.kind === "cluster" ? found.major : PG_MAJOR,
  };
}

main().catch((err) => {
  console.error(err.message ?? err);
  process.exit(1);
});
