import { z } from "zod";
import {
  queryRows,
  type SqlQueryable,
} from "@plugins/database/plugins/sql-rows/core";
import { MAX_CONNECTIONS } from "./paths";

const MB = 1024 * 1024;

/**
 * The cluster's buffer cache, the one memory every database on it shares.
 *
 * Sized to the working set, measured on the dev machine on 2026-11-15
 * (task-1794712858-a1qjk5): main's database is 2.6 GB, 770 MB of it outside
 * its three append-only archives (traces, mail_messages — since dropped —,
 * chord_loop_windows),
 * its hot tables (tasks, conversations, notifications, conversation_turns,
 * live_state_*, page_blocks, slow_ops…) about 300 MB — and every running
 * worktree backend reads its own copy of the same tables (7 databases had
 * sessions at once). On initdb's 128 MB the cache held none of that: in 10
 * days `tasks` (37 MB) was read back from the OS 42.7 M times (325 GB, its
 * whole size ~9,000 times over), `attempts` (2 MB) 2.8 M times; and the
 * autovacuum launcher's visit to each of the ~490 databases once a minute
 * pulls ~60–90 cold catalog pages each, evicting more buffers (432 M) than
 * every client backend together (297 M) — at ~800 evictions/s, a full
 * turnover of 128 MB every ~20 s, so nothing read less often than that stays.
 *
 * 1 GB holds main's whole non-archive set plus the hot sets of the running
 * worktrees, and makes one clock sweep take minutes instead of seconds, so a
 * page read every few minutes stays. Not more: what main reads past it is the
 * archives, scanned rarely, and the OS page cache behind the cluster still
 * serves a miss. Bounded by the machine's RAM (1/16, never under initdb's
 * 128 MB) so a packaged install on a small laptop does not reserve a gigabyte
 * of memory it shares with builds, browsers and agents.
 */
const SHARED_BUFFERS_MAX_BYTES = 1024 * MB;
const SHARED_BUFFERS_MIN_BYTES = 128 * MB;

/** `shared_buffers` for a machine with `ramBytes` of memory, in whole MB. */
export function sharedBuffersBytes(ramBytes: number): number {
  return Math.min(
    SHARED_BUFFERS_MAX_BYTES,
    Math.max(SHARED_BUFFERS_MIN_BYTES, Math.floor(ramBytes / 16 / MB) * MB),
  );
}

/**
 * The settings Postgres reads only when the postmaster starts, for a machine
 * with `ramBytes` of memory — passed on its command line by the start script
 * (`-c name=value`, which wins over `postgresql.conf`). A changed value
 * reaches a running cluster only on its next full restart: a reattach cannot
 * apply it, so the start script says which differ (`pendingServerSettings`)
 * instead of letting the difference go unseen.
 */
export function clusterServerSettings(
  ramBytes: number,
): Readonly<Record<string, string>> {
  return {
    max_connections: String(MAX_CONNECTIONS),
    shared_buffers: `${sharedBuffersBytes(ramBytes) / MB}MB`,
  };
}

/**
 * The scratch cluster's buffer cache: the running worktrees' hot copies of
 * main's tables (~300 MB each, a handful at once) and the test pool. Sized
 * like the durable one (1/16 of RAM) but capped lower — the durable cluster
 * keeps its 1 GB until its next restart, and the two together should stay
 * within what one cluster had: measure both hit rates after the move before
 * moving either.
 */
const SCRATCH_SHARED_BUFFERS_MAX_BYTES = 640 * MB;

/** The scratch cluster's `shared_buffers` for a machine with `ramBytes`, in whole MB. */
export function scratchSharedBuffersBytes(ramBytes: number): number {
  return Math.min(
    SCRATCH_SHARED_BUFFERS_MAX_BYTES,
    sharedBuffersBytes(ramBytes),
  );
}

/**
 * The scratch cluster's postmaster-start settings: crash-UNSAFE by design.
 * Every database in it is a copy of something durable (a worktree's fork of
 * main, a test-pool member), so no write in it is worth an fsync:
 *
 * - `fsync = off`, `synchronous_commit = off`: nothing waits on the disk. A
 *   Postgres crash still loses nothing (the OS page cache holds the writes
 *   and recovery replays WAL as usual); an OS crash may corrupt the cluster,
 *   which its start then wipes (`scripts/start.ts`).
 * - `full_page_writes = off`: no page images after a checkpoint — half of
 *   the old shared cluster's WAL bytes.
 * - `wal_level = minimal` (needs `max_wal_senders = 0`): a table created and
 *   filled in one transaction writes no WAL at all, which is what a fork's
 *   frozen load does (`database/admin`).
 * - `checkpoint_timeout = 30min`, `max_wal_size = 8GB`: checkpoints exist
 *   only to bound recovery, and recovery here is cheap to give up.
 *
 * Same `max_connections` as the durable cluster: its PgBouncer budgets the
 * lanes against it the same way (`database/pgbouncer`).
 */
export function scratchServerSettings(
  ramBytes: number,
): Readonly<Record<string, string>> {
  return {
    max_connections: String(MAX_CONNECTIONS),
    shared_buffers: `${scratchSharedBuffersBytes(ramBytes) / MB}MB`,
    fsync: "off",
    synchronous_commit: "off",
    full_page_writes: "off",
    wal_level: "minimal",
    max_wal_senders: "0",
    checkpoint_timeout: "30min",
    max_wal_size: "8GB",
  };
}

/**
 * Where Postgres writes its log: itself, through its logging collector — a
 * child of the postmaster, restarted by it if it dies — appending to
 * `logFile` (`PG_LOG_FILE`, the gateway's service channel). Never through a
 * process outside the cluster: until 2026-11-30 the postmaster's stderr was a
 * pipe into a gateway log relay, and when that relay died (2026-11-17 22:04)
 * the live cluster's log was lost for 13 days, nothing able to reattach it.
 *
 * Postgres's own rotation is off (age and size 0): the file keeps one name,
 * and the gateway bounds it — its watchdog moves it into the channel's backups
 * past the bound and runs the start script with `--reopen-log`, which calls
 * `pg_rotate_logfile()` (`gateway/service_log.go`). `logging_collector` is read
 * only when the postmaster starts, so a running cluster takes all of this on
 * its next full restart.
 */
export function clusterLogSettings(
  logFile: string,
): Readonly<Record<string, string>> {
  const slash = logFile.lastIndexOf("/");
  if (slash <= 0) throw new Error(`not an absolute file path: ${logFile}`);
  return {
    logging_collector: "on",
    log_directory: logFile.slice(0, slash),
    log_filename: logFile.slice(slash + 1),
    log_rotation_age: "0",
    log_rotation_size: "0",
  };
}

const PendingRow = z.object({
  name: z.string(),
  running: z.string(),
  wanted: z.string(),
});
export type PendingServerSetting = z.infer<typeof PendingRow>;

/**
 * The entries of `wanted` the running cluster has another value for, both in
 * the cluster's own spelling (`current_setting`: `128MB`, `500`, `1d`). A
 * setting counted in bytes compares as bytes (`1GB` = `1024MB`); any other
 * compares as text, so a time-valued one is wanted in the cluster's spelling
 * (`0`, `1d`).
 */
export async function pendingServerSettings(
  client: SqlQueryable,
  wanted: Readonly<Record<string, string>>,
): Promise<PendingServerSetting[]> {
  return queryRows(client, {
    sql:
      "SELECT s.name, current_setting(s.name) AS running, w.value AS wanted " +
      "FROM pg_settings s " +
      "JOIN unnest($1::text[], $2::text[]) AS w(name, value) ON w.name = s.name " +
      "WHERE CASE WHEN s.unit LIKE '%B' " +
      "THEN pg_size_bytes(current_setting(s.name)) <> pg_size_bytes(w.value) " +
      "ELSE current_setting(s.name) <> w.value END",
    params: [Object.keys(wanted), Object.values(wanted)],
    row: PendingRow,
  });
}
