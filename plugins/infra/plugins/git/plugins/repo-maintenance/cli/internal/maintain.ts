import { unlink } from "node:fs/promises";
import {
  type AppPath,
  joinAppPath,
} from "@plugins/infra/plugins/host-fs/plugins/user-path/core";
import { GIT, LSOF } from "@plugins/infra/plugins/paths/server";
import {
  getMainRepoRoot,
  spawnCaptured,
  spawnExpectOk,
} from "@plugins/infra/plugins/spawn/core";
import { exists } from "@plugins/packages/plugins/timed-fs/core";
import {
  describeCounts,
  judgeLockHolders,
  maintenanceWasSkipped,
  parseCountObjects,
  type ObjectStoreCounts,
} from "./object-store";

// Wedge-breakers, not latency police (spawn's house style): count-objects,
// rev-parse and lsof read a few hundred entries; prune-packed stats every
// loose object once (~100k on the worst day seen).
const READ_TIMEOUT_MS = 2 * 60_000;
const PRUNE_PACKED_TIMEOUT_MS = 10 * 60_000;
// The run itself: a first run packs ~100k loose objects; an hourly one ~1–2k.
const RUN_TIMEOUT_MS = 45 * 60_000;
// More loose objects than this left after a run means the store is not being
// kept up with (a skipped or failing run, or a writer outpacing an hour) — the
// state that made every cold read slow. git's own auto-gc threshold is 6,700.
const LOOSE_ALARM = 20_000;

// The tasks git documents as safe beside concurrent git processes: they only
// ever ADD files (a split commit-graph, a pack of loose objects, a
// multi-pack-index and a consolidated pack) and delete only what is already
// duplicated elsewhere (loose copies of packed objects, packs the
// multi-pack-index stopped referencing a run earlier). Never `gc` / `prune`:
// those delete unreachable objects and expire reflogs, which this job does not
// decide (refs and history retention are not its business). In this order:
// `--task` runs them in the order given.
const TASKS = ["commit-graph", "loose-objects", "incremental-repack"] as const;

// The lock files these tasks take (git's lockfile: `<file>.lock`, its
// descriptor held open for as long as the lock is). A run killed mid-way — a
// reboot, a SIGKILL, our own deadline's SIGKILL — leaves them, and git never
// expires one: a stale maintenance.lock makes every run exit 0 having done
// nothing (2026-11-22 → 12-01), a stale multi-pack-index or commit-graph-chain
// lock fails its task every hour.
const TASK_LOCKS = [
  ["objects", "maintenance.lock"],
  ["objects", "pack", "multi-pack-index.lock"],
  ["objects", "info", "commit-graph.lock"],
  ["objects", "info", "commit-graphs", "commit-graph-chain.lock"],
] as const;

// Bounds on the pack-objects children the tasks start (`-c` reaches them
// through GIT_CONFIG_PARAMETERS). Demoted to the background tier anyway; these
// cap what one run can take of a shared host (default: one delta thread per
// core, unbounded window memory per thread).
const PACK_CONFIG = [
  "-c",
  "pack.threads=4",
  "-c",
  "pack.windowMemory=256m",
  // Pack every loose object in one run (default 50k a run): the store must not
  // need several hours to recover from a backlog.
  "-c",
  "maintenance.loose-objects.batchSize=0",
];

async function git(
  repo: string,
  args: string[],
  timeoutMs: number,
): Promise<string> {
  const r = await spawnExpectOk([GIT, "-C", repo, ...args], {
    tier: "background",
    timeoutMs,
  });
  return r.stdout;
}

async function countObjects(repo: string): Promise<ObjectStoreCounts> {
  return parseCountObjects(
    await git(repo, ["count-objects", "-v"], READ_TIMEOUT_MS),
  );
}

/**
 * Clear every task lock no process has open for writing. Returns the pids holding one
 * that is live (the run then skips: a maintenance is going, an orphaned one
 * included), or null when the way is clear.
 */
async function clearDeadLocks(
  commonDir: AppPath,
  log: (line: string) => void,
): Promise<{ path: AppPath; pids: string[] } | null> {
  for (const segments of TASK_LOCKS) {
    const path = joinAppPath(commonDir, ...segments);
    if (!(await exists(path))) continue;
    const r = await spawnCaptured([LSOF, "-w", "-F", "pa", path], {
      tier: "background",
      timeoutMs: READ_TIMEOUT_MS,
    });
    const holders = judgeLockHolders(r);
    if (holders.kind === "held") return { path, pids: holders.pids };
    if (holders.kind === "unknown") {
      throw new Error(
        `could not tell whether ${path} is held: lsof ${r.ended}, stdout ${JSON.stringify(r.stdout.trim())}, stderr ${JSON.stringify(r.stderr.trim())}`,
      );
    }
    // Nobody has it open for writing, so no git holds it; a new holder cannot appear
    // under it (git creates a lock with O_EXCL, refused while this file is).
    await unlink(path);
    log(
      `removed ${path}: no process had it open for writing — a killed run's leftover, which made git skip or fail this task on every run since`,
    );
  }
  return null;
}

/**
 * One maintenance pass over the shared repo's object store. Throws when git
 * fails or when loose objects are still piling up after the pass; returns
 * without work when a live maintenance holds a task lock.
 */
export async function maintainRepo(log: (line: string) => void): Promise<void> {
  const repo = await getMainRepoRoot();
  // The common git dir, as an AppPath derived from the repo root (which
  // getMainRepoRoot reads as its parent) and checked against git's answer.
  const commonDir = joinAppPath(repo, ".git");
  const reported = (
    await git(
      repo,
      ["rev-parse", "--path-format=absolute", "--git-common-dir"],
      READ_TIMEOUT_MS,
    )
  ).trim();
  if (reported !== commonDir) {
    throw new Error(
      `the shared repo's git dir is ${reported}, not ${commonDir}: repo maintenance runs on a checkout's own .git only`,
    );
  }

  const before = await countObjects(repo);
  log(`before: ${describeCounts(before)}`);

  const live = await clearDeadLocks(commonDir, log);
  if (live !== null) {
    log(
      `skipped: ${live.path} is held by pid ${live.pids.join(", ")} — a maintenance is going; the next hour retries`,
    );
    return;
  }

  const argv = [
    GIT,
    "-C",
    repo,
    ...PACK_CONFIG,
    "maintenance",
    "run",
    "--no-quiet",
    "--no-detach",
    ...TASKS.map((t) => `--task=${t}`),
  ];
  const startedAt = performance.now();
  const r = await spawnCaptured(argv, {
    tier: "background",
    timeoutMs: RUN_TIMEOUT_MS,
    mergeStderr: true,
  });
  const output = r.stdout.trim();
  if (r.exitCode !== 0) {
    throw new Error(
      `${argv.join(" ")} failed (${r.ended}):\n${output.slice(-4000)}`,
    );
  }
  if (maintenanceWasSkipped(output)) {
    // Taken between the check above and git's own: another run is going.
    log(`skipped: git found the maintenance lock taken (${output})`);
    return;
  }
  log(
    `${TASKS.join(" + ")}: ${((performance.now() - startedAt) / 1000).toFixed(1)} s`,
  );

  // loose-objects deletes the loose copies of packed objects at the START of
  // its next run (git's two-step: a reader that listed the pack directory
  // before the new pack existed still finds the loose copy meanwhile). Doing
  // it now, as `git repack -d` does after every pack, trades that hour of
  // grace for not keeping the whole batch on disk twice: nothing is lost (each
  // file deleted is in a pack already written), and a reader that misses both
  // re-reads the pack directory.
  await git(repo, ["prune-packed"], PRUNE_PACKED_TIMEOUT_MS);

  const after = await countObjects(repo);
  log(`after: ${describeCounts(after)}`);
  if (after.garbage > 0) {
    // Temp packs a killed run left (objects/pack/tmp_pack_*): only gc/prune
    // removes them, and neither runs here. Said every run, so it is seen.
    log(
      `${after.garbage} garbage files (${(after.garbageKiB / 1024).toFixed(0)} MiB) in the object store — a killed pack run's leftovers; nothing here removes them`,
    );
  }
  if (after.loose > LOOSE_ALARM) {
    throw new Error(
      `the shared repo still has ${after.loose} loose objects after a maintenance run (alarm at ${LOOSE_ALARM}; before: ${describeCounts(before)}): its objects are not being packed, so every cold git read opens thousands of files`,
    );
  }
}
