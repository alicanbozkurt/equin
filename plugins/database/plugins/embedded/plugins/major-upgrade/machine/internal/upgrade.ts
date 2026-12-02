import { rename, rm, statfs } from "node:fs/promises";
import { availableParallelism } from "node:os";
import { join } from "node:path";
import { readdir } from "@plugins/packages/plugins/timed-fs/core";
import { spawnCaptured } from "@plugins/infra/plugins/spawn/core";
import {
  dataDirName,
  PG_MAJOR,
  resolveClusterDir,
  takeClusterLifecycleLock,
  writeClusterPointer,
} from "@plugins/database/plugins/embedded/server";
import {
  fixupsFor,
  isBeforeCommit,
  OLD_DIR_RETENTION_MS,
  planMajorUpgrade,
  recoveryFor,
  type PlanFacts,
  type UpgradePlan,
  type UpgradeStatus,
} from "../../core";
import type { ResolvedSides, UpgradeSide } from "./binaries";
import { canCloneIn } from "./copy";
import {
  clearFailureMark,
  pointerMajor,
  readFailureMark,
  readStatus,
  takeUpgradeLock,
  upgradePaths,
  windowDirs,
  writeFailureMark,
  writeStatus,
  type UpgradePaths,
} from "./files";
import { runFixups } from "./fixups";
import { runTool, UpgradeStepError } from "./tool";
import {
  commitStatus,
  discardPrepared,
  prepareAndCheck,
  restartPending,
  runWindow,
  type UpgradeHost,
  type WindowOutcome,
} from "./window";

/**
 * How the binaries of both sides are had: main's declared deps on a desktop
 * (`resolveDeclaredSides`), a release bundle's vendored trees on a release
 * host. Asked only when an upgrade is due.
 */
export type ResolveSides = (fromMajor: number) => Promise<ResolvedSides>;

export interface UpgradeOptions {
  host: UpgradeHost;
  resolveSides: ResolveSides;
  /** The major to upgrade to: `PG_MAJOR` (a test names its own). */
  declaredMajor?: number;
}

/** The plan with the facts it was made from, and the sides when they resolved. */
export interface PlannedUpgrade {
  plan: UpgradePlan;
  facts: PlanFacts | null;
  sides: { from: UpgradeSide; to: UpgradeSide } | null;
}

/**
 * Gather the facts and make the plan. Reads only: the cluster's pointer and
 * dirs, the failure mark, the disk, the binaries (installing their package
 * copies when absent).
 */
export async function planUpgrade(
  opts: UpgradeOptions,
): Promise<PlannedUpgrade> {
  const { pgDir } = opts.host;
  const declaredMajor = opts.declaredMajor ?? PG_MAJOR;
  const cluster = await resolveClusterDir(pgDir);
  const clusterMajor = cluster.kind === "cluster" ? cluster.major : null;
  const base = { clusterMajor, declaredMajor };
  if (clusterMajor === null || clusterMajor >= declaredMajor) {
    return {
      plan: planMajorUpgrade(emptyFacts(base)),
      facts: null,
      sides: null,
    };
  }
  const paths = upgradePaths(pgDir);
  const failureMark = await readFailureMark(paths);
  const resolved =
    declaredMajor - clusterMajor === 1
      ? await opts.resolveSides(clusterMajor)
      : null;
  const dataDir = join(pgDir, dataDirName(clusterMajor));
  const [fs, dataBytes, canClone, databases] = await Promise.all([
    statfs(pgDir),
    diskUsage(dataDir),
    canCloneIn(pgDir),
    countDatabases(dataDir),
  ]);
  const facts: PlanFacts = {
    ...base,
    failureMark,
    missingTools:
      resolved === null || resolved.kind === "ok"
        ? { from: [], to: [] }
        : { from: resolved.from, to: resolved.to },
    canClone,
    freeBytes: fs.bavail * fs.bsize,
    dataBytes,
    databases,
    cores: availableParallelism(),
  };
  return {
    plan: planMajorUpgrade(facts),
    facts,
    sides:
      resolved?.kind === "ok" ? { from: resolved.from, to: resolved.to } : null,
  };
}

export type CheckOutcome =
  | { kind: "current" | "blocked"; planned: PlannedUpgrade }
  | { kind: "passed"; planned: PlannedUpgrade }
  | {
      kind: "failed";
      planned: PlannedUpgrade;
      error: string;
      outputTail: string;
    };

/**
 * `./equin db upgrade --check`: the plan, and when an upgrade is due, the live
 * pre-check (`initdb` of the new cluster beside the old, `pg_upgrade --check`
 * against the running cluster). No downtime; nothing kept. Refused while a
 * window is open or was interrupted: the cluster may be stopped then, and a
 * check would start it behind the window's back.
 */
export async function checkUpgrade(
  opts: UpgradeOptions,
): Promise<CheckOutcome> {
  const paths = upgradePaths(opts.host.pgDir);
  const lock = await lockOrThrow(paths);
  try {
    const status = await readStatus(paths);
    if (status?.state === "upgrading") {
      throw new Error(
        `a ${status.from} → ${status.to} upgrade window is open or was interrupted (at "${status.step}"): run \`./equin db upgrade\` to finish or recover it before checking`,
      );
    }
    const planned = await planUpgrade(opts);
    if (planned.plan.kind !== "upgrade") {
      return { kind: planned.plan.kind, planned };
    }
    const sides = planned.sides!;
    const dirs = windowDirs(opts.host.pgDir, sides.from.major, sides.to.major);
    try {
      await prepareAndCheck(opts.host, { ...sides, jobs: planned.plan.jobs });
      return { kind: "passed", planned };
    } catch (err) {
      return {
        kind: "failed",
        planned,
        error: err instanceof Error ? err.message : String(err),
        outputTail: err instanceof UpgradeStepError ? err.outputTail : "",
      };
    } finally {
      await discardPrepared(dirs, sides);
    }
  } finally {
    await lock.release();
  }
}

export type UpgradeOutcome =
  | { kind: "current"; major: number | null }
  | { kind: "blocked"; from: number; to: number; why: string }
  | WindowOutcome;

/**
 * `./equin db upgrade`: first finish what an earlier run left — an
 * interrupted window, backends a committed window did not restart, fixups
 * that failed after the start — then plan, pre-check live, and run the
 * window. A pre-check failure costs no downtime and is marked and reported
 * the same way. `retry` clears the failure mark first (`--retry`), under the
 * same lock.
 */
export async function runUpgrade(
  opts: UpgradeOptions,
  run: { retry?: boolean } = {},
): Promise<UpgradeOutcome> {
  const paths = upgradePaths(opts.host.pgDir);
  const lock = await lockOrThrow(paths);
  try {
    if (run.retry === true) await clearFailureMark(paths);
    let attempt = 1;
    const status = await readStatus(paths);
    if (status?.state === "upgrading") {
      const recovered = await recoverInterrupted(opts, status);
      if (recovered.kind !== "retry") return recovered;
      attempt = recovered.attempt;
    } else if (status?.state === "committed") {
      await finishCommitted(opts.host, paths, status);
    }
    const planned = await planUpgrade(opts);
    const plan = planned.plan;
    if (plan.kind === "current") return { kind: "current", major: plan.major };
    if (plan.kind === "blocked") return plan;
    const sides = planned.sides!;
    const host = opts.host;
    host.say(
      `upgrading PostgreSQL ${plan.from} → ${plan.to}: ${plan.databases} databases, ${plan.mode}, ${plan.jobs} jobs, about ${plan.estimateSeconds} s offline`,
    );
    try {
      host.say("pre-check (the cluster stays up)");
      await prepareAndCheck(host, { ...sides, jobs: plan.jobs });
    } catch (err) {
      await discardPrepared(windowDirs(host.pgDir, plan.from, plan.to), sides);
      return await failBeforeWindow(opts, plan.from, plan.to, err);
    }
    return await runWindow(host, {
      ...sides,
      mode: plan.mode,
      jobs: plan.jobs,
      estimateSeconds: plan.estimateSeconds,
      attempt,
    });
  } finally {
    await lock.release();
  }
}

/** `--retry`: clear the failure mark (a failed or reverted upgrade's), then run. */
export async function retryUpgrade(
  opts: UpgradeOptions,
): Promise<UpgradeOutcome> {
  return runUpgrade(opts, { retry: true });
}

/**
 * A committed upgrade with work left: rerun fixups that failed (on the live
 * cluster — they are idempotent and take their own locks), and restart
 * backends the window held and could not restart.
 */
async function finishCommitted(
  host: UpgradeHost,
  paths: UpgradePaths,
  status: UpgradeStatus & { state: "committed" },
): Promise<void> {
  if (status.fixups === "failed") {
    host.say(`rerunning the PostgreSQL ${status.to} fixups that failed`);
    await runFixups(
      host,
      fixupsFor(host.fixups, status.from, status.to),
      availableParallelism(),
      host.say,
    );
    await writeStatus(paths, { ...status, fixups: "done" });
  }
  if (status.pendingRestart.length > 0) {
    await restartPending(host, paths, status.pendingRestart);
  }
}

/** A pre-check failure: nothing went down; marked and reported like a window failure. */
async function failBeforeWindow(
  opts: UpgradeOptions,
  from: number,
  to: number,
  err: unknown,
): Promise<UpgradeOutcome> {
  const step = err instanceof UpgradeStepError ? err.step : "check";
  const error = err instanceof Error ? err.message : String(err);
  const at = new Date().toISOString();
  const paths = upgradePaths(opts.host.pgDir);
  await writeFailureMark(paths, { from, to, step, error, at });
  await writeStatus(paths, { state: "failed", from, to, step, at });
  await opts.host.fileReport({
    from,
    to,
    step,
    error,
    outputTail: err instanceof UpgradeStepError ? err.outputTail : "",
    stillServing: true,
    onMajor: from,
    at,
  });
  opts.host.say(`pre-check failed (no downtime): ${error}`);
  return {
    kind: "failed",
    from,
    to,
    step,
    error,
    stillServing: true,
    onMajor: from,
  };
}

/**
 * A window found open with its holder gone (the upgrade lock was free): a
 * crash or a reboot inside it. The pointer says whether it committed
 * (`recoveryFor`):
 *
 * - committed → start the new cluster, rerun the idempotent fixups, restart
 *   the backends the window held — nothing to undo;
 * - not committed → clean up what the window left, bring the old cluster and
 *   the backends back, and retry once (a second interruption fails).
 */
async function recoverInterrupted(
  opts: UpgradeOptions,
  status: UpgradeStatus & { state: "upgrading" },
): Promise<UpgradeOutcome | { kind: "retry"; attempt: number }> {
  const { host } = opts;
  const paths = upgradePaths(host.pgDir);
  const dirs = windowDirs(host.pgDir, status.from, status.to);
  const onPointer = await pointerMajor(host.pgDir);
  const recovery = recoveryFor(status, onPointer ?? status.from);
  host.say(
    `found the ${status.from} → ${status.to} window interrupted at "${status.step}" (attempt ${status.attempt}): ${recovery.kind}`,
  );
  const resolved = await opts.resolveSides(status.from);
  const sides = resolved.kind === "ok" ? resolved : null;
  if (recovery.kind === "finish") {
    await host.control.releaseServices();
    let fixups: "done" | "failed" = "done";
    try {
      await runFixups(
        host,
        fixupsFor(host.fixups, status.from, status.to),
        availableParallelism(),
        host.say,
      );
    } catch (err) {
      fixups = "failed";
      host.say(
        `the fixups failed (the next run reruns them): ${err instanceof Error ? err.message : String(err)}`,
      );
    }
    await commitStatus(paths, status, dirs, null, {
      fixups,
      pendingRestart: status.heldBackends,
    });
    await restartPending(host, paths, status.heldBackends);
    await discardPrepared(dirs, sides);
    return {
      kind: "upgraded",
      from: status.from,
      to: status.to,
      windowMs: 0,
      fixupError:
        fixups === "failed"
          ? "the fixups failed after an interrupted window; rerun ./equin db upgrade"
          : null,
    };
  }
  // Not committed: the pointer still names the old cluster. Whatever the dead
  // window built is garbage; the old dir was never written.
  if (onPointer !== status.to) {
    await rm(dirs.next, { recursive: true, force: true });
  }
  await discardPrepared(dirs, sides);
  await host.control.releaseServices();
  if (status.heldBackends.length > 0) {
    await host.control.restartBackends(status.heldBackends);
  }
  const at = new Date().toISOString();
  const step = isBeforeCommit(status.step) ? status.step : "commit";
  // The window is closed now, whatever comes next: a plan that answers
  // `blocked` must not leave it `upgrading` for every later run to recover.
  await writeStatus(paths, {
    state: "failed",
    from: status.from,
    to: status.to,
    step,
    at,
  });
  if (recovery.kind === "retry") return recovery;
  await writeFailureMark(paths, {
    from: status.from,
    to: status.to,
    step,
    error: recovery.why,
    at,
  });
  await host.fileReport({
    from: status.from,
    to: status.to,
    step,
    error: recovery.why,
    outputTail: "",
    stillServing: true,
    onMajor: status.from,
    at,
  });
  return {
    kind: "failed",
    from: status.from,
    to: status.to,
    step,
    error: recovery.why,
    stillServing: true,
    onMajor: status.from,
  };
}

export type RevertOutcome =
  | { kind: "reverted"; from: number; to: number }
  | { kind: "refused"; why: string };

/**
 * `./equin db upgrade --revert`: back to the cluster the last upgrade started
 * from, while its data dir is still kept. EVERY WRITE SINCE THE UPGRADE IS
 * LOST — the old cluster is exactly as the window left it. The new cluster is
 * moved aside (`data-pg<to>.reverted-<epoch ms>`, deleted by the retention job
 * after 30 days), and the failure mark says `reverted`, so nothing upgrades
 * again on its own.
 *
 * A failure before the pointer moved leaves the new cluster live: its
 * services and the backends are started again on it, and the error thrown.
 */
export async function revertUpgrade(
  opts: UpgradeOptions,
): Promise<RevertOutcome> {
  const { host } = opts;
  const paths = upgradePaths(host.pgDir);
  const lock = await lockOrThrow(paths);
  try {
    const status = await readStatus(paths);
    if (status?.state !== "committed") {
      return {
        kind: "refused",
        why: `there is no committed upgrade to revert (status: ${status?.state ?? "none"})`,
      };
    }
    if (status.oldDirDeletedAt !== null) {
      return {
        kind: "refused",
        why: `PostgreSQL ${status.from}'s data dir was deleted on ${status.oldDirDeletedAt}: nothing to revert to`,
      };
    }
    if ((await pointerMajor(host.pgDir)) !== status.to) {
      return {
        kind: "refused",
        why: `the pointer does not name PostgreSQL ${status.to}`,
      };
    }
    const sides = await opts.resolveSides(status.from);
    if (sides.kind !== "ok") {
      return {
        kind: "refused",
        why: `the binaries are missing: ${[...sides.from, ...sides.to].join(", ")}`,
      };
    }
    const dirs = windowDirs(host.pgDir, status.from, status.to);
    const reason = `Reverting PostgreSQL ${status.to} → ${status.from}`;
    const held: string[] = [];
    const letGo = async () => {
      await host.control.releaseServices();
      await host.control.restartBackends(held);
    };
    await host.control.holdBackends(reason, async (name) => {
      held.push(name);
    });
    await host.control.holdServices(reason);
    const lifecycle = await takeClusterLifecycleLock(host.pgDir, reason);
    if (lifecycle.kind === "busy") {
      await letGo();
      return {
        kind: "refused",
        why: lifecycleBusyWhy(lifecycle.holder),
      };
    }
    const setAside = `${dirs.next}.reverted-${Date.now()}`;
    try {
      await runTool(
        "stop",
        [
          join(sides.to.serverBin, "pg_ctl"),
          "stop",
          "-D",
          dirs.next,
          "-m",
          "fast",
          "-w",
          "-t",
          "300",
        ],
        { timeoutMs: 360_000 },
      );
      await writeClusterPointer(host.pgDir, dirs.old);
    } catch (err) {
      // The pointer still names the new cluster (or the stop failed with it
      // running): bring it back as it was, then say why.
      await lifecycle.release();
      await letGo();
      throw err;
    }
    // The pointer names the old cluster now: from here, a failure still
    // starts it and lets everything go before it is thrown.
    let failure: unknown = null;
    try {
      await rename(dirs.next, setAside);
      const now = Date.now();
      await writeStatus(paths, {
        state: "reverted",
        from: status.from,
        to: status.to,
        at: new Date(now).toISOString(),
        setAside,
      });
      await writeFailureMark(paths, {
        from: status.from,
        to: status.to,
        step: "reverted",
        error: "reverted by hand (./equin db upgrade --revert)",
        at: new Date(now).toISOString(),
      });
    } catch (err) {
      failure = err;
    }
    await lifecycle.release();
    await letGo();
    if (failure !== null) throw failure;
    return { kind: "reverted", from: status.from, to: status.to };
  } finally {
    await lock.release();
  }
}

/**
 * After the window, with the app back: the statistics pg_upgrade did not
 * carry over, then a full ANALYZE — what the new major's release notes ask.
 * The app works meanwhile, with coarser plans until it ends (P0 on main:
 * 168 s + 237 s with 4 jobs).
 */
export async function analyzeAfterUpgrade(
  host: Pick<UpgradeHost, "pgDir" | "socketDir" | "port" | "user">,
  clientBin: string,
): Promise<void> {
  const paths = upgradePaths(host.pgDir);
  const setAnalyze = async (analyze: "running" | "done" | "failed") => {
    const status = await readStatus(paths);
    if (status?.state === "committed")
      await writeStatus(paths, { ...status, analyze });
  };
  await setAnalyze("running");
  const common = [
    "-h",
    host.socketDir,
    "-p",
    String(host.port),
    "-U",
    host.user,
    "--all",
    "--jobs",
    "4",
  ];
  try {
    await runTool(
      "analyze",
      [
        join(clientBin, "vacuumdb"),
        ...common,
        "--analyze-in-stages",
        "--missing-stats-only",
      ],
      { timeoutMs: 3 * 60 * 60_000 },
    );
    await runTool(
      "analyze",
      [join(clientBin, "vacuumdb"), ...common, "--analyze-only"],
      { timeoutMs: 3 * 60 * 60_000 },
    );
  } catch (err) {
    await setAnalyze("failed");
    throw err;
  }
  await setAnalyze("done");
}

/**
 * The retention sweep (`major-upgrade.old-dir-retention`): once the revert
 * window has passed, delete the data dir the last upgrade started from —
 * never the one the pointer names — and every reverted cluster set aside
 * (`data-pg<N>.reverted-<epoch ms>`, read by its name, so a later status
 * record does not hide one).
 */
export async function sweepRetainedDirs(
  pgDir: string,
  now: number,
  say: (line: string) => void,
): Promise<void> {
  const paths = upgradePaths(pgDir);
  const lock = await takeUpgradeLock(paths);
  if (lock === null) {
    say(
      "an upgrade holds the upgrade lock: nothing deleted until the next sweep",
    );
    return;
  }
  try {
    const status = await readStatus(paths);
    const live = await pointerMajor(pgDir);
    if (
      status?.state === "committed" &&
      status.oldDirDeletedAt === null &&
      now >= Date.parse(status.oldDirDeleteAfter) &&
      live !== status.from
    ) {
      say(
        `deleting ${status.oldDir} (PostgreSQL ${status.from}, kept since ${status.at})`,
      );
      await rm(status.oldDir, { recursive: true, force: true });
      await writeStatus(paths, {
        ...status,
        oldDirDeletedAt: new Date(now).toISOString(),
      });
    }
    for (const name of await readdir(pgDir)) {
      const m = /^data-pg(\d+)\.reverted-(\d+)$/.exec(name);
      if (m === null || now < Number(m[2]) + OLD_DIR_RETENTION_MS) continue;
      say(`deleting ${name} (a reverted PostgreSQL ${m[1]} cluster)`);
      await rm(join(pgDir, name), { recursive: true, force: true });
    }
  } finally {
    await lock.release();
  }
}

async function lockOrThrow(
  paths: UpgradePaths,
): Promise<{ release: () => Promise<void> }> {
  const lock = await takeUpgradeLock(paths);
  if (lock === null) {
    throw new Error(
      `another PostgreSQL major upgrade holds ${paths.lock}: wait for it to end`,
    );
  }
  return lock;
}

function lifecycleBusyWhy(
  holder: { pid: number; what: string } | null,
): string {
  return `the cluster's lifecycle lock is held (${holder === null ? "by a holder that has not said what it does" : `${holder.what}, pid ${holder.pid}`})`;
}

function emptyFacts(base: {
  clusterMajor: number | null;
  declaredMajor: number;
}): PlanFacts {
  return {
    ...base,
    failureMark: null,
    missingTools: { from: [], to: [] },
    canClone: false,
    freeBytes: 0,
    dataBytes: 0,
    databases: 0,
    cores: 1,
  };
}

/** A data dir's size on disk (`du -sk`). */
export async function diskUsage(dir: string): Promise<number> {
  const r = await spawnCaptured(["du", "-sk", dir], { timeoutMs: 10 * 60_000 });
  const kb = Number(r.stdout.split(/\s/, 1)[0]);
  if (r.exitCode !== 0 || !Number.isFinite(kb)) {
    throw new Error(`du -sk ${dir} failed (${r.ended}): ${r.stderr.trim()}`);
  }
  return kb * 1024;
}

/** The cluster's databases, templates included: one dir each under `base/` — what pg_upgrade's time scales with. */
export async function countDatabases(dataDir: string): Promise<number> {
  return (await readdir(join(dataDir, "base"))).filter((n) => /^\d+$/.test(n))
    .length;
}
