/**
 * Host CPU load for a measurement: the ONE way an e2e or profiling script
 * loads the machine's cores (`startCpuLoad`).
 *
 * Why it is one primitive, and why it has no knobs for priority. On
 * 2026-12-01 at 01:20 UTC the Mac was force-restarted by the kernel watchdog
 * ("no checkins from watchdogd in 90 seconds", task-1796088438-0l7mxy):
 * `cold-open.ts --busy 54 --busy-foreground` had started 54 spinners at
 * NORMAL priority (3× the 18 cores), the script hung under its own load so its
 * kill-at-end never ran, and the spinners outlived it for ~17 min. With every
 * core taken by non-background work, a `taskpolicy -b` process holding a
 * kernel lock in the posix_spawn path (no priority inheritance there) went
 * unscheduled for 115 s; launchd, then watchdogd, blocked behind it. About
 * 90 s of foreground saturation is enough to panic the machine.
 *
 * So a spinner made here is, by construction:
 *  - **background-demoted, always** — `backgroundArgv` (darwinbg: the
 *    efficiency cores, below every foreground thread). There is no foreground
 *    option, and a host where demotion is off (`NO_SPAWN_PRIORITY=1`, an OS
 *    with no priority tool) refuses to start the load rather than run it at
 *    normal priority;
 *  - **tied to its parent** — killed on the script's exit, on SIGINT / SIGTERM
 *    / SIGHUP and on `finish()`, and, for a parent that dies without running
 *    any of those (SIGKILL, a crash in native code), the spinner itself
 *    watches its parent pid and exits once it is reparented;
 *  - **a fraction of the host, in all** — this process runs at most
 *    `cpuLoadCap(cores)` spinners, every live load counted, and `./equin run`
 *    admits at most `HOST_POOLS.e2e.size` (2) e2e runs at once, so the whole
 *    host runs at most a third of its cores' worth (3 per run, 6 in all on
 *    this 18-core Mac: half its 12 efficiency cores, where darwinbg runs).
 *    Darwinbg spinners compete with every other darwinbg thread — the one
 *    the 12-01 panic starved was darwinbg too — so a demoted load must
 *    still leave that tier most of its cores;
 *  - **bounded in time** — it ends itself after `maxMs` (at most
 *    `MAX_CPU_LOAD_MS`) whatever the parent does.
 *
 * `e2e-harness/no-cpu-spinner` (lint) refuses a busy loop written
 * anywhere else.
 */
import { availableParallelism, tmpdir } from "node:os";
import type { Subprocess } from "bun";
import { backgroundArgv } from "@plugins/packages/plugins/spawn-priority/core";
import { HOST_POOLS } from "@plugins/infra/plugins/host/plugins/host-admission/core";
import { onBeforeFinish } from "./report";

/**
 * The most spinners one process may run, all its loads together: a third of
 * the cores, split over the e2e runs the host admits at once.
 */
export function cpuLoadCap(cores: number): number {
  return Math.max(1, Math.floor(cores / (3 * HOST_POOLS.e2e.size)));
}

/** Spinners of this process's loads not stopped yet. */
let spinning = 0;
/** The longest a load may last; every spinner ends itself after it. */
export const MAX_CPU_LOAD_MS = 20 * 60_000;
/** How many loop turns between two looks at the parent and the clock. */
const CHECK_EVERY = 0x3ffff;

export interface CpuLoadOptions {
  /** How many CPU-spinning processes: a positive integer, ≤ cpuLoadCap(cores) with every other live load. */
  spinners: number;
  /** Each spinner ends itself after this long (ms), ≤ MAX_CPU_LOAD_MS. */
  maxMs: number;
}

export interface CpuLoad {
  /** The spinners' pids, for a caller that reports them. */
  readonly pids: readonly number[];
  /**
   * Whether every spinner is still spinning — false once one ended on its
   * deadline or died, so a script can say its load did not last the run.
   */
  running(): boolean;
  /** Kill every spinner now (idempotent). */
  stop(): void;
}

/** The code each spinner runs: spin, and exit once orphaned or past its end. */
export function spinnerSource(parentPid: number, maxMs: number): string {
  return [
    `const parent = ${parentPid};`,
    `const end = Date.now() + ${maxMs};`,
    `for (let i = 1; ; i++) {`,
    `  if ((i & ${CHECK_EVERY}) === 0 && (process.ppid !== parent || Date.now() >= end)) process.exit(0);`,
    `}`,
  ].join("\n");
}

/** Refuses a load outside the bounds, naming the bound. */
export function assertCpuLoadBounds(
  { spinners, maxMs }: CpuLoadOptions,
  cores: number,
  alreadySpinning = 0,
): void {
  const cap = cpuLoadCap(cores);
  if (
    !Number.isInteger(spinners) ||
    spinners < 1 ||
    alreadySpinning + spinners > cap
  )
    throw new Error(
      `startCpuLoad: at most ${cap} spinners per run on ${cores} cores (${HOST_POOLS.e2e.size} e2e runs at once), ${alreadySpinning} already spinning; got ${spinners}`,
    );
  if (!Number.isFinite(maxMs) || maxMs <= 0 || maxMs > MAX_CPU_LOAD_MS)
    throw new Error(
      `startCpuLoad: maxMs must be in (0, ${MAX_CPU_LOAD_MS}], got ${maxMs}`,
    );
}

const SIGNAL_EXIT: Record<"SIGINT" | "SIGTERM" | "SIGHUP", number> = {
  SIGINT: 130,
  SIGTERM: 143,
  SIGHUP: 129,
};

/**
 * Start `spinners` background-priority CPU spinners for at most `maxMs`.
 * Stopped by `stop()`, by the script's exit or a terminating signal, by
 * `finish()`, by their own deadline, or by their parent's death.
 */
export function startCpuLoad(opts: CpuLoadOptions): CpuLoad {
  assertCpuLoadBounds(opts, availableParallelism(), spinning);
  const argv = [process.execPath, "-e", spinnerSource(process.pid, opts.maxMs)];
  const demoted = backgroundArgv(argv);
  if (demoted.length === argv.length)
    throw new Error(
      "startCpuLoad: this host runs spawns without background demotion (NO_SPAWN_PRIORITY=1, or no priority tool on this OS); a CPU load at normal priority can starve the kernel's own work, so none is started",
    );
  const procs: Subprocess[] = [];
  let stopped = false;
  const onSignal = (signal: NodeJS.Signals) => {
    stop();
    process.exit(SIGNAL_EXIT[signal as keyof typeof SIGNAL_EXIT]);
  };
  const stop = () => {
    if (stopped) return;
    stopped = true;
    spinning -= opts.spinners;
    for (const p of procs.splice(0)) p.kill("SIGKILL");
    process.off("exit", stop);
    for (const s of Object.keys(SIGNAL_EXIT)) process.off(s, onSignal);
    unregister();
  };
  // Registered before the first spawn, so no spinner exists unwatched.
  process.on("exit", stop);
  for (const s of Object.keys(SIGNAL_EXIT)) process.on(s, onSignal);
  const unregister = onBeforeFinish(async () => stop());
  spinning += opts.spinners;
  for (let i = 0; i < opts.spinners; i++)
    procs.push(
      Bun.spawn(demoted, {
        stdio: ["ignore", "ignore", "ignore"],
        // Outside the checkout: no bunfig preload, nothing of the script's env
        // but what bun needs to start.
        cwd: tmpdir(),
        env: { PATH: process.env.PATH ?? "" },
      }),
    );
  const pids = procs.map((p) => p.pid);
  return {
    pids,
    running: () =>
      !stopped &&
      procs.every((p) => p.exitCode === null && p.signalCode === null),
    stop,
  };
}
