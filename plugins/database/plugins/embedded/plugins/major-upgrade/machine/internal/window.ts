import { mkdtemp, rename, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { INITDB_LOCALE_ARGS } from "@plugins/database/core";
import {
  exists,
  readdir,
  readFile,
} from "@plugins/packages/plugins/timed-fs/core";
import {
  postmasterPidFileOf,
  readClusterMajor,
  serverMajor,
  takeClusterLifecycleLock,
  writeClusterPointer,
} from "@plugins/database/plugins/embedded/server";
import {
  describeDowntime,
  fixupsFor,
  OLD_DIR_RETENTION_MS,
  type CopyMode,
  type MajorUpgradeFixup,
  type PgMajorUpgradeFailed,
  type UpgradeStep,
} from "../../core";
import { assembleBinDir, type UpgradeSide } from "./binaries";
import type { ClusterControl } from "./control";
import { copyDataDir } from "./copy";
import {
  pointerMajor,
  readStatus,
  upgradePaths,
  windowDirs,
  writeFailureMark,
  writeStatus,
  type UpgradePaths,
  type WindowDirs,
} from "./files";
import { runFixups } from "./fixups";
import { runTool, tailOf, UpgradeStepError } from "./tool";

/** Everything the upgrader acts on, gathered by its caller (the CLI, the convergence run, a test). */
export interface UpgradeHost {
  /** The cluster's `postgres/` dir: data dirs, pointer, lifecycle lock. */
  pgDir: string;
  /** The live cluster's socket dir, port and superuser. */
  socketDir: string;
  port: number;
  user: string;
  control: ClusterControl;
  /** The fixups the build collected (`declaredFixups()`). */
  fixups: readonly MajorUpgradeFixup[];
  say: (line: string) => void;
  /** File the `pg-major-upgrade-failed` report (`fileReportFromProcess` on a host). */
  fileReport: (report: PgMajorUpgradeFailed) => Promise<void>;
  /**
   * Test seam: fail the window at the start of this step, as a failure of
   * that step would — every rollback path is exercised this way.
   */
  failAt?: UpgradeStep;
}

export interface WindowInput {
  from: UpgradeSide;
  to: UpgradeSide;
  mode: CopyMode;
  jobs: number;
  estimateSeconds: number;
  /** 1 for a first window, 2 for the one retry of an interrupted window. */
  attempt: number;
}

export type WindowOutcome =
  | {
      kind: "upgraded";
      from: number;
      to: number;
      windowMs: number;
      /** The fixups failed after the new cluster was up: reported, rerun by the next run. */
      fixupError: string | null;
    }
  | {
      kind: "failed";
      from: number;
      to: number;
      step: UpgradeStep;
      error: string;
      /** Whether the cluster is up (false: it is down — act now). */
      stillServing: boolean;
      /** The major the pointer names after the rollback: `from`, or `to` when the rollback could not complete. */
      onMajor: number;
    };

/** pg_ctl stop's wait: the shutdown checkpoint of a busy cluster. */
const STOP_TIMEOUT_SEC = 300;
const STOP_BOUND_MS = (STOP_TIMEOUT_SEC + 60) * 1000;
/** initdb of an empty cluster: seconds (P0: 4.6 s). */
const INITDB_BOUND_MS = 10 * 60_000;
/** pg_upgrade: 114 s on main's 79 databases; a wedge-breaker an order above. */
const PG_UPGRADE_BOUND_MS = 60 * 60_000;
/** The private ports pg_upgrade's own postmasters listen on (sockets only, in a private dir). */
const OLD_PRIVATE_PORT = 50432;
const NEW_PRIVATE_PORT = 50433;

export function migratingReason(
  from: number,
  to: number,
  estimateSeconds: number,
): string {
  return `Migrating PostgreSQL ${from} → ${to} (${describeDowntime(estimateSeconds)})`;
}

/**
 * A work dir with a SHORT path: pg_upgrade puts its postmasters' sockets in
 * it, and a socket path must fit a sockaddr_un (104 bytes on macOS).
 */
async function workDir(): Promise<string> {
  return mkdtemp(join(tmpdir(), "pgup-"));
}

/**
 * Before the window, with the cluster live: `initdb` the new major's cluster
 * into `data-pg<to>.partial` (the start script's flags), then `pg_upgrade
 * --check` against the RUNNING old cluster. A failure here costs no downtime.
 * Leaves `.partial` for the window (or for `discardPrepared`).
 */
export async function prepareAndCheck(
  host: UpgradeHost,
  input: Pick<WindowInput, "from" | "to" | "jobs">,
): Promise<void> {
  const dirs = windowDirs(host.pgDir, input.from.major, input.to.major);
  await discardPrepared(dirs, input);
  failIfInjected(host, "prepare");
  // pg_upgrade checks a cluster "live" only when its postmaster.pid exists;
  // without one it would start the old cluster itself, on its real data dir,
  // beside the gateway's watchdog. So a live check needs a live cluster.
  if (!(await exists(postmasterPidFileOf(dirs.old)))) {
    throw new UpgradeStepError(
      "prepare",
      `the cluster is not running (no ${postmasterPidFileOf(dirs.old)}): the pre-check runs against the live cluster — start it, then run the upgrade again`,
    );
  }
  await runTool(
    "prepare",
    [
      join(input.to.serverBin, "initdb"),
      "-D",
      dirs.partial,
      "-U",
      host.user,
      "-A",
      "trust",
      ...INITDB_LOCALE_ARGS,
    ],
    { timeoutMs: INITDB_BOUND_MS },
  );
  failIfInjected(host, "check");
  await pgUpgrade(host, input, dirs, { check: true, oldDir: dirs.old });
}

/**
 * Remove what an earlier, unfinished window or check left: the throwaway copy
 * and `.partial` — never the live dir, never the pointer's. A postmaster
 * pg_upgrade started in one (a window killed mid-run) is stopped first with
 * the binaries of that dir's major; without them, a live one is refused, never
 * deleted from under.
 */
export async function discardPrepared(
  dirs: WindowDirs,
  sides: { from: UpgradeSide; to: UpgradeSide } | null,
): Promise<void> {
  for (const [dir, side] of [
    [dirs.copy, sides?.from],
    [dirs.partial, sides?.to],
  ] as const) {
    if (await exists(postmasterPidFileOf(dir))) {
      if (side === undefined) {
        throw new Error(
          `a postmaster may still run in ${dir} (its postmaster.pid is there) and its binaries are not at hand: stop it, then run the upgrade again`,
        );
      }
      await runTool(
        "prepare",
        [
          join(side.serverBin, "pg_ctl"),
          "stop",
          "-D",
          dir,
          "-m",
          "immediate",
          "-w",
          "-t",
          "60",
        ],
        { timeoutMs: 120_000 },
      ).catch((err: unknown) => {
        // A stale file (its postmaster long gone) makes pg_ctl fail; the
        // pidfile's process is what matters, and pg_ctl said it is not there.
        if (
          !(err instanceof UpgradeStepError) ||
          !/no server running|PID file .* does not exist|is the server running/i.test(
            err.outputTail,
          )
        ) {
          throw err;
        }
      });
    }
    await rm(dir, { recursive: true, force: true });
  }
}

/**
 * The window: equin is offline from the backends' hold to their restart.
 * Runs after `prepareAndCheck` passed, under the upgrader's lock.
 *
 * 1. hold the backends (their page says what is happening; each is recorded
 *    as it is held) and the cluster's services (no watchdog restart);
 * 2. take the cluster's lifecycle lock, stop the old postmaster;
 * 3. clone `data-pg<from>` into a throwaway copy, in parallel;
 * 4. `pg_upgrade --swap` from the copy into `.partial` — the swap only ever
 *    moves the COPY's files: `data-pg<from>` is never modified, and stays
 *    the rollback;
 * 5. rename `.partial` to `data-pg<to>`, swap the pointer to it, let the
 *    lifecycle lock go;
 * 6. release the services: the start script starts the new cluster;
 * 7. the fixups, on every database, in parallel;
 * 8. restart the backends.
 *
 * A failure up to 6 rolls back to the old cluster: nothing has written to the
 * new one. From 7 on it does not: once the new cluster is up, central (never
 * held) and a cold-started idle backend may have written to it, so going back
 * would lose those writes. A failed fixup is recorded (`fixups: "failed"`) and
 * reported, the backends come back on the new major, and the next run reruns
 * the fixups on the live cluster.
 */
export async function runWindow(
  host: UpgradeHost,
  input: WindowInput,
): Promise<WindowOutcome> {
  const paths = upgradePaths(host.pgDir);
  const dirs = windowDirs(host.pgDir, input.from.major, input.to.major);
  const reason = migratingReason(
    input.from.major,
    input.to.major,
    input.estimateSeconds,
  );
  const started = performance.now();
  const startedAt = new Date().toISOString();
  const progress: Progress = {
    heldBackends: [],
    servicesHeld: false,
    lifecycle: null,
    pointerSwapped: false,
    servicesReleased: false,
  };
  // An object, not a `let`: the catch reads the step the body reached, which
  // a narrowed `let` would hide from the type checker.
  const at: { step: UpgradeStep } = { step: "hold-backends" };
  const record = () =>
    writeStatus(paths, {
      state: "upgrading",
      from: input.from.major,
      to: input.to.major,
      step: at.step,
      startedAt,
      pid: process.pid,
      attempt: input.attempt,
      heldBackends: progress.heldBackends,
      estimateSeconds: input.estimateSeconds,
    });
  const enter = async (next: UpgradeStep) => {
    at.step = next;
    await record();
    failIfInjected(host, next);
  };

  try {
    await enter("hold-backends");
    host.say(`holding the backends: ${reason}`);
    await host.control.holdBackends(reason, async (name) => {
      progress.heldBackends = [...progress.heldBackends, name];
      await record();
    });
    await enter("hold-services");
    progress.servicesHeld = true;
    await host.control.holdServices(reason);

    await enter("stop");
    const lock = await takeClusterLifecycleLock(
      host.pgDir,
      `PostgreSQL major upgrade ${input.from.major} → ${input.to.major}`,
    );
    if (lock.kind === "busy") {
      throw new UpgradeStepError(
        "stop",
        `the cluster's lifecycle lock is held (${lock.holder === null ? "a holder that has not said what it does" : `${lock.holder.what}, pid ${lock.holder.pid}`}): not stopping the cluster under it`,
      );
    }
    progress.lifecycle = lock;
    await stopPostmaster(input.from, dirs.old, "stop");

    await enter("copy");
    host.say(`copying ${dirs.old} (${input.mode}, ${input.jobs} at once)`);
    await copyDataDir(dirs.old, dirs.copy, input.mode, input.jobs);

    await enter("pg-upgrade");
    host.say("pg_upgrade --swap");
    await pgUpgrade(host, input, dirs, { check: false, oldDir: dirs.copy });

    await enter("install");
    const written = await readClusterMajor(dirs.partial);
    const binaries = await serverMajor(input.to.serverBin);
    if (written !== binaries) {
      throw new UpgradeStepError(
        "install",
        `${dirs.partial} holds PostgreSQL ${written ?? "no cluster"} after pg_upgrade, not the ${binaries} its binaries run`,
      );
    }
    await rm(dirs.next, { recursive: true, force: true });
    await rename(dirs.partial, dirs.next);

    await enter("commit");
    await writeClusterPointer(host.pgDir, dirs.next);
    progress.pointerSwapped = true;
    await progress.lifecycle.release();
    progress.lifecycle = null;

    await enter("start");
    host.say(`starting PostgreSQL ${input.to.major}`);
    progress.servicesReleased = true;
    await host.control.releaseServices();
  } catch (err) {
    return await rollBack(host, input, dirs, progress, at.step, err);
  }

  // The new cluster is up and may have been written to: forward only.
  let fixupError: string | null = null;
  try {
    await enter("fixups");
    await runFixups(
      host,
      fixupsFor(host.fixups, input.from.major, input.to.major),
      input.jobs,
      host.say,
    );
  } catch (err) {
    fixupError = err instanceof Error ? err.message : String(err);
    host.say(
      `the fixups failed (the next ./equin db upgrade reruns them): ${fixupError}`,
    );
  }
  at.step = "restart-backends";
  const windowMs = Math.round(performance.now() - started);
  await commitStatus(
    paths,
    { from: input.from.major, to: input.to.major },
    dirs,
    windowMs,
    {
      fixups: fixupError === null ? "done" : "failed",
      pendingRestart: progress.heldBackends,
    },
  );
  if (fixupError !== null) {
    await host.fileReport({
      from: input.from.major,
      to: input.to.major,
      step: "fixups",
      error: fixupError,
      outputTail: "",
      stillServing: true,
      onMajor: input.to.major,
      at: new Date().toISOString(),
    });
  }
  await restartPending(host, paths, progress.heldBackends);
  await rm(dirs.copy, { recursive: true, force: true });
  host.say(
    `upgraded PostgreSQL ${input.from.major} → ${input.to.major} in ${Math.round(windowMs / 1000)} s`,
  );
  return {
    kind: "upgraded",
    from: input.from.major,
    to: input.to.major,
    windowMs,
    fixupError,
  };
}

/**
 * Restart the backends a committed window held, then clear them from the
 * status. Thrown on failure with the list still recorded: the next run
 * restarts what is left (a backend that does not come back is that backend's
 * failure, never a reason to leave the others held).
 */
export async function restartPending(
  host: UpgradeHost,
  paths: UpgradePaths,
  names: readonly string[],
): Promise<void> {
  if (names.length > 0) {
    host.say(`restarting ${names.length} backends`);
    await host.control.restartBackends(names);
  }
  const status = await readStatus(paths);
  if (status?.state === "committed") {
    await writeStatus(paths, { ...status, pendingRestart: [] });
  }
}

interface Progress {
  heldBackends: string[];
  servicesHeld: boolean;
  lifecycle: { release: () => Promise<void> } | null;
  pointerSwapped: boolean;
  servicesReleased: boolean;
}

export async function commitStatus(
  paths: UpgradePaths,
  majors: { from: number; to: number },
  dirs: WindowDirs,
  windowMs: number | null,
  rest: { fixups: "done" | "failed"; pendingRestart: string[] },
): Promise<void> {
  const now = Date.now();
  await writeStatus(paths, {
    state: "committed",
    from: majors.from,
    to: majors.to,
    at: new Date(now).toISOString(),
    windowMs,
    oldDir: dirs.old,
    oldDirDeleteAfter: new Date(now + OLD_DIR_RETENTION_MS).toISOString(),
    oldDirDeletedAt: null,
    analyze: "pending",
    ...rest,
  });
}

/**
 * Back to the old cluster after a failure at `step` (at most `start`: the new
 * cluster took no app write yet). Each step runs only once the one before it
 * held, so nothing is deleted on a guess:
 *
 * - after the commit: hold the services again, take the lifecycle lock, stop
 *   the new postmaster, point back at `data-pg<from>`, read the pointer back —
 *   only then is `data-pg<to>` removed. A step of those that fails stops the
 *   rollback where it is: the install stays on the new major (running, if its
 *   postmaster could not be stopped), said in the report;
 * - the throwaway dirs removed (stray postmasters stopped first);
 * - the services and backends started again;
 * - then the mark, the `failed` status and the report.
 */
async function rollBack(
  host: UpgradeHost,
  input: WindowInput,
  dirs: WindowDirs,
  progress: Progress,
  step: UpgradeStep,
  cause: unknown,
): Promise<WindowOutcome> {
  const paths = upgradePaths(host.pgDir);
  const error = cause instanceof Error ? cause.message : String(cause);
  const outputTail = cause instanceof UpgradeStepError ? cause.outputTail : "";
  host.say(
    `step "${step}" failed: ${error}${outputTail ? `\n${outputTail}` : ""}`,
  );
  host.say(`rolling back to PostgreSQL ${input.from.major}`);
  // Every rollback step's failure is collected and said, never dropped: the
  // report and the outcome carry them all.
  const problems: string[] = [];
  const attempt = async (
    what: string,
    fn: () => Promise<void>,
  ): Promise<boolean> => {
    const r = await settled(fn);
    if (r.kind === "failed") problems.push(`${what}: ${r.error}`);
    return r.kind === "done";
  };

  let onMajor = input.from.major;
  if (progress.pointerSwapped) {
    onMajor = input.to.major;
    const back =
      (!progress.servicesReleased ||
        (await attempt("hold the services again", () =>
          host.control.holdServices(
            `Rolling back PostgreSQL ${input.to.major} → ${input.from.major}`,
          ),
        ))) &&
      (await attempt("take the lifecycle lock", async () => {
        if (progress.lifecycle !== null) return;
        const lock = await takeClusterLifecycleLock(
          host.pgDir,
          `rollback of the PostgreSQL ${input.from.major} → ${input.to.major} upgrade`,
        );
        if (lock.kind === "busy") throw new Error(lifecycleBusy(lock.holder));
        progress.lifecycle = lock;
      })) &&
      (await attempt("stop the new cluster", () =>
        stopPostmaster(input.to, dirs.next, step),
      )) &&
      (await attempt("point back at the old cluster", async () => {
        await writeClusterPointer(host.pgDir, dirs.old);
        const now = await pointerMajor(host.pgDir);
        if (now !== input.from.major) {
          throw new Error(
            `the pointer reads PostgreSQL ${now ?? "none"} after the swap back`,
          );
        }
      }));
    if (back) {
      onMajor = input.from.major;
      await attempt("remove the new cluster", () =>
        rm(dirs.next, { recursive: true, force: true }),
      );
    }
  } else {
    await attempt("remove the new cluster", () =>
      rm(dirs.next, { recursive: true, force: true }),
    );
  }
  await attempt("remove the throwaway dirs", () =>
    discardPrepared(dirs, input),
  );
  if (progress.lifecycle !== null) {
    const lock = progress.lifecycle;
    await attempt("release the lifecycle lock", () => lock.release());
  }
  let stillServing = true;
  if (progress.servicesHeld) {
    stillServing = await attempt(
      `start the PostgreSQL ${onMajor} cluster`,
      () => host.control.releaseServices(),
    );
  }
  if (progress.heldBackends.length > 0) {
    await attempt("restart the backends", () =>
      host.control.restartBackends(progress.heldBackends),
    );
  }
  const at = new Date().toISOString();
  const fullError =
    problems.length === 0
      ? error
      : `${error}\nThe rollback did not complete: ${problems.join("; ")}`;
  await writeFailureMark(paths, {
    from: input.from.major,
    to: input.to.major,
    step,
    error: fullError,
    at,
  });
  await writeStatus(paths, {
    state: "failed",
    from: input.from.major,
    to: input.to.major,
    step,
    at,
  });
  await host.fileReport({
    from: input.from.major,
    to: input.to.major,
    step,
    error: fullError,
    outputTail,
    stillServing,
    onMajor,
    at,
  });
  return {
    kind: "failed",
    from: input.from.major,
    to: input.to.major,
    step,
    error: fullError,
    stillServing,
    onMajor,
  };
}

/** Whether `fn` completed, or why it did not. */
async function settled(
  fn: () => Promise<void>,
): Promise<{ kind: "done" } | { kind: "failed"; error: string }> {
  try {
    await fn();
    return { kind: "done" };
  } catch (err) {
    return {
      kind: "failed",
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

function lifecycleBusy(holder: { pid: number; what: string } | null): string {
  return `the cluster's lifecycle lock is held (${holder === null ? "by a holder that has not said what it does" : `${holder.what}, pid ${holder.pid}`})`;
}

/** `pg_ctl stop -m fast` the postmaster of `dataDir` with `side`'s binaries; nothing to do when none runs. */
async function stopPostmaster(
  side: UpgradeSide,
  dataDir: string,
  step: UpgradeStep,
): Promise<void> {
  if (!(await exists(postmasterPidFileOf(dataDir)))) return;
  await runTool(
    step,
    [
      join(side.serverBin, "pg_ctl"),
      "stop",
      "-D",
      dataDir,
      "-m",
      "fast",
      "-w",
      "-t",
      String(STOP_TIMEOUT_SEC),
    ],
    { timeoutMs: STOP_BOUND_MS },
  );
  if (await exists(postmasterPidFileOf(dataDir))) {
    throw new UpgradeStepError(
      step,
      `the postmaster of ${dataDir} still holds its postmaster.pid after pg_ctl stop`,
    );
  }
}

/**
 * Run pg_upgrade from `oldDir` into `.partial`: `--check` against the live
 * cluster (`oldDir` is then the real data dir, only read), or the upgrade with
 * `--swap` on the throwaway copy. Each side's bin dir is assembled from its
 * server and client packages; pg_upgrade's postmasters listen in a private
 * short socket dir on private ports, never the live cluster's.
 */
async function pgUpgrade(
  host: UpgradeHost,
  input: Pick<WindowInput, "from" | "to" | "jobs">,
  dirs: WindowDirs,
  opts: { check: boolean; oldDir: string },
): Promise<void> {
  const work = await workDir();
  try {
    const oldBin = await assembleBinDir(input.from, join(work, "old"));
    const newBin = await assembleBinDir(input.to, join(work, "new"));
    const step: UpgradeStep = opts.check ? "check" : "pg-upgrade";
    const argv = [
      join(newBin, "pg_upgrade"),
      ...(opts.check ? ["--check"] : []),
      "--swap",
      "--jobs",
      String(input.jobs),
      "-b",
      oldBin,
      "-B",
      newBin,
      "-d",
      opts.oldDir,
      "-D",
      dirs.partial,
      "-U",
      host.user,
      "-s",
      work,
      // A live check reads the old cluster's socket from its postmaster.pid
      // and needs its real port; otherwise pg_upgrade starts it privately.
      "-p",
      String(opts.check ? host.port : OLD_PRIVATE_PORT),
      "-P",
      String(NEW_PRIVATE_PORT),
    ];
    try {
      await runTool(step, argv, { timeoutMs: PG_UPGRADE_BOUND_MS, cwd: work });
    } catch (err) {
      if (err instanceof UpgradeStepError) {
        throw new UpgradeStepError(
          step,
          err.message,
          [err.outputTail, await pgUpgradeLogTail(dirs.partial)]
            .filter(Boolean)
            .join("\n--- pg_upgrade logs ---\n"),
          { cause: err },
        );
      }
      throw err;
    }
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}

/** The end of pg_upgrade's own logs (`<new>/pg_upgrade_output.d/<stamp>/log/*.log`), the detail its stdout points at. */
async function pgUpgradeLogTail(partial: string): Promise<string> {
  const root = join(partial, "pg_upgrade_output.d");
  if (!(await exists(root))) return "";
  const parts: string[] = [];
  for (const stamp of await readdir(root)) {
    const logDir = join(root, stamp, "log");
    if (!(await exists(logDir))) continue;
    for (const name of await readdir(logDir)) {
      const text = await readFile(join(logDir, name), "utf-8");
      if (text.trim() !== "") parts.push(`${name}:\n${tailOf(text)}`);
    }
  }
  return parts.join("\n");
}

function failIfInjected(host: UpgradeHost, step: UpgradeStep): void {
  if (host.failAt === step) {
    throw new UpgradeStepError(step, `injected failure at step "${step}"`);
  }
}
