import { defineSecretNamespace } from "@plugins/infra/plugins/secrets/core";

/**
 * Tier 1 of agent access to a deployed site's box: an unprivileged account
 * whose permissions ARE the guard. Design:
 * `research/2026-11-25-global-box-investigation-access.md` §1–§4.
 */

/** The box account the inspect key logs in as. Never root, never the run user. */
export const INSPECT_ACCOUNT = "equin-inspect";

/** The read-only Postgres role `inspect-sql` connects as. */
export const INSPECT_DB_ROLE = "equin_inspect";

/** Where converge installs the box-side scripts (root-owned, 0755). */
export const BOX_ACCESS_LIB_DIR = "/usr/local/lib/equin";

/** The forced command of the inspect key: every session of it runs this. */
export const INSPECT_SHELL_PATH = `${BOX_ACCESS_LIB_DIR}/inspect-shell`;

/**
 * The one command the inspect account may run as a composition's run user
 * (sudoers): SQL on stdin, run through psql as {@link INSPECT_DB_ROLE}.
 */
export const INSPECT_SQL_PATH = `${BOX_ACCESS_LIB_DIR}/inspect-sql`;

/** journald `SYSLOG_IDENTIFIER` of every audit entry `inspect-shell` writes. */
export const INSPECT_JOURNAL_ID = "equin-inspect";

/**
 * The last stderr line `inspect-shell` writes: this prefix, then the command's
 * exit code. The session itself always exits 0 once the command ran, so an
 * SSH failure is only ever the transport, and a command's own non-zero exit
 * (`grep` finding nothing) keeps its stdout.
 */
export const INSPECT_EXIT_TRAILER = "@@equin-inspect-exit ";

/** Bounds `inspect-shell` holds every command to. */
export const INSPECT_LIMITS = Object.freeze({
  /** Wall clock per command; `timeout` kills it (exit 124) past this. */
  timeoutSec: 120,
  /** stdout past this is cut (the CLI says so). */
  maxStdoutBytes: 16 * 1024 * 1024,
  /** stderr past this is cut. */
  maxStderrBytes: 1024 * 1024,
  /** `ulimit -f`: the largest file a command may write (scratch in /tmp). */
  maxFileBytes: 64 * 1024 * 1024,
  /** The account's slice: CPU share of one core, memory, processes. */
  cpuQuotaPct: 50,
  memoryMaxMb: 512,
  tasksMax: 64,
  /** psql wall clock inside `inspect-sql`, under the session's own timeout. */
  sqlTimeoutSec: 100,
  /** Role-level `statement_timeout`. */
  statementTimeoutSec: 30,
  /** Role-level `CONNECTION LIMIT`. */
  connectionLimit: 2,
  /**
   * The largest SQL `inspect-sql` takes. It journals every query in full
   * before running it, so a bigger one is refused rather than recorded in
   * part (a query is rarely over a few KB; this keeps one entry small).
   */
  maxSqlBytes: 64 * 1024,
});

/**
 * The journal entry phases `inspect-shell` and `inspect-sql` write
 * (`INSPECT_PHASE`): a command's start and end, and each query `inspect-sql`
 * ran inside it. Every entry of one session carries the same `INSPECT_RUN`.
 */
export const INSPECT_PHASES = ["start", "end", "sql"] as const;

/**
 * Each server's inspect key (ed25519, private half), keyed by server id.
 *
 * `machine` scope, unlike the deploy key's `deploy-ssh` (instance): the inspect
 * key is the agents' credential, meant to be used from every checkout, and a
 * server id is the same row in main and every worktree fork. Instance scope
 * would leave a key minted by a worktree's converge in that worktree's overlay,
 * invisible to every other agent, and the next converge from main would mint a
 * second one and replace the box's authorized key. Its power is bounded on the
 * box, so sharing it costs nothing.
 */
export const INSPECT_KEY_NAMESPACE = defineSecretNamespace("deploy-inspect", {
  scope: "machine",
  worktrees: {
    kind: "readable",
    why: "each server's inspect key — the agents' read-only, audited account on the box (`./equin box`)",
  },
});
