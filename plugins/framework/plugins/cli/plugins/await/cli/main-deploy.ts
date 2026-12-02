import { basename, resolve } from "node:path";
import { existsSync, readFile } from "@plugins/packages/plugins/timed-fs/core";
import {
  flockRelease,
  flockTryShared,
  waitForFlock,
} from "@plugins/packages/plugins/flock/core";
import { openOwnedFdSync } from "@plugins/packages/plugins/owned-fd/core";
import { AWAIT_EXIT } from "@plugins/framework/plugins/cli/plugins/await/core";
import {
  DeployRunRecordSchema,
  mainDeployState,
  type MainDeployReadings,
  type MainDeployState,
} from "@plugins/build/plugins/converge/core";
import { readServedDeployment } from "@plugins/build/plugins/deployment/cli";
import { watchForCommand } from "@plugins/infra/plugins/file-watcher/cli";
import {
  worktreeArtifacts,
  worktreeDataDir,
} from "@plugins/infra/plugins/paths/server";
import {
  MAIN_COMPOSITION_ID,
  namespaceFor,
  type Namespace,
} from "@plugins/infra/plugins/namespace/core";
import {
  getMainRepoRoot,
  getWorktreeRoot,
  spawnCaptured,
} from "@plugins/infra/plugins/spawn/core";
import { wallNow } from "@plugins/packages/plugins/deadline/core";

/**
 * Re-read on a heartbeat as well as on events: a run SIGKILLed mid-deploy
 * frees the lock and writes nothing, so no file event says so — that must
 * cost seconds, not the whole wait. The same safety net as the op wait's.
 */
const HEARTBEAT_MS = 15_000;

/** Where main lives, read once. */
interface MainTarget {
  /** Main's repository (the git store `refs/heads/main` lives in). */
  repo: string;
  /** Its git dir (`.git`), whose `refs/heads` a push writes. */
  gitDir: string;
  namespace: Namespace;
}

async function git(
  cwd: string,
  args: string[],
): Promise<{ code: number; out: string; err: string }> {
  const r = await spawnCaptured(["git", ...args], { cwd, timeoutMs: 30_000 });
  return { code: r.exitCode, out: r.stdout.trim(), err: r.stderr.trim() };
}

/** Is `ancestor` in `descendant`'s history (or the same commit)? */
async function holds(
  repo: string,
  descendant: string,
  ancestor: string,
): Promise<boolean> {
  const r = await git(repo, [
    "merge-base",
    "--is-ancestor",
    ancestor,
    descendant,
  ]);
  if (r.code === 0) return true;
  if (r.code === 1) return false;
  throw new Error(
    `git merge-base --is-ancestor ${ancestor} ${descendant} failed (exit ${r.code}): ${r.err}`,
  );
}

/** Does a convergence run hold main's deploy lock right now? Never waits. */
function deployLockHeld(namespace: Namespace): boolean {
  const path = worktreeArtifacts.deployLock(namespace);
  if (!existsSync(path)) return false;
  const owned = openOwnedFdSync(path, "r");
  try {
    if (!flockTryShared(owned.fd)) return true;
    flockRelease(owned.fd);
    return false;
  } finally {
    owned.close();
  }
}

async function readRecord(
  namespace: Namespace,
): Promise<MainDeployReadings["record"]> {
  const path = worktreeArtifacts.deployRun(namespace);
  if (!existsSync(path)) return { kind: "absent" };
  return {
    kind: "present",
    record: DeployRunRecordSchema.parse(
      JSON.parse(await readFile(path, "utf-8")),
    ),
  };
}

/** One reading of where `sha` stands in main's deploy. */
async function readState(
  main: MainTarget,
  sha: string,
): Promise<MainDeployState> {
  const landed = await holds(main.repo, "refs/heads/main", sha);
  if (!landed)
    return mainDeployState({
      landed,
      record: { kind: "absent" },
      lockHeld: false,
      headHolds: false,
      served: null,
    });
  // The record BEFORE the lock: a record with no end read before a free lock
  // is a run that died, never one that started in between.
  let record = await readRecord(main.namespace);
  let lockHeld = deployLockHeld(main.namespace);
  if (!lockHeld && record.kind === "present" && record.record.ended === null) {
    // …unless it ENDED in between: a run writes its end before it frees the
    // lock, so a free lock means the end (if any) is on disk now. Read again.
    const again = await readRecord(main.namespace);
    if (
      again.kind === "present" &&
      (again.record.pid !== record.record.pid ||
        again.record.startedAt !== record.record.startedAt)
    )
      // Another run started since: it holds the lock (or just did) — wait on it.
      lockHeld = true;
    record = again;
  }
  const head = record.kind === "present" ? record.record.head : null;
  const deployment = await readServedDeployment(main.namespace);
  const web = deployment.deployable.find((c) => c.id === "web");
  const servedCommit = web?.commit.resolved ? web.commit.value : null;
  return mainDeployState({
    landed,
    record,
    lockHeld,
    headHolds: head !== null && (await holds(main.repo, head, sha)),
    served:
      servedCommit === null
        ? null
        : {
            commit: servedCommit,
            holds: await holds(main.repo, servedCommit, sha),
          },
  });
}

function describeState(s: MainDeployState): string {
  switch (s.kind) {
    case "not-landed":
      return "not on main yet — waiting for the push to land";
    case "running":
      return "main's convergence run is deploying — waiting for it to end";
    case "waiting":
      return `on main; ${s.why}`;
    case "ok":
      return `ok — ${s.line}`;
    case "failed":
      return (
        `FAILED at the ${s.step} step — ${s.line}` +
        (s.report === null
          ? ""
          : `\n  filed as a \`${s.report}\` report (Debug → Reports on main)`)
      );
    case "blocked":
      return `BLOCKED — ${s.why}`;
  }
}

function settled(s: MainDeployState): boolean {
  return s.kind === "ok" || s.kind === "failed" || s.kind === "blocked";
}

/**
 * `./equin await main-deploy [<sha>]`: wait until main's convergence run that
 * holds `sha` (default: this checkout's HEAD — after `./equin push`, the commit
 * just landed) has ended, and answer its verdict: ok (main serves a build
 * holding it, and the run ended cleanly), failed (the step, and the report it
 * filed), or blocked (main will not deploy it on its own).
 *
 * Push-based, like the op wait: a file event on main's `refs/heads` (the push
 * landing) or on main's data dir (the run's record), the deploy lock taken
 * SHARED while a run holds it (granted by the kernel the instant it ends), and
 * the heartbeat for a run that died without a word. Never holds the lock: a
 * wait must never keep a deploy back.
 */
export async function awaitMainDeploy(
  shaArg: string | undefined,
  maxWaitMs: number,
): Promise<never> {
  const root = await getWorktreeRoot();
  const wanted = shaArg ?? "HEAD";
  const resolved = await git(root, [
    "rev-parse",
    "--verify",
    "--quiet",
    `${wanted}^{commit}`,
  ]);
  if (resolved.code !== 0 || resolved.out === "") {
    console.error(`Not a commit here: ${wanted}.`);
    process.exit(AWAIT_EXIT.nothing);
  }
  const sha = resolved.out;
  const repo = await getMainRepoRoot(root);
  const common = await git(repo, ["rev-parse", "--git-common-dir"]);
  if (common.code !== 0)
    throw new Error(`git rev-parse --git-common-dir failed: ${common.err}`);
  const main: MainTarget = {
    repo,
    gitDir: resolve(repo, common.out),
    namespace: namespaceFor(MAIN_COMPOSITION_ID, { kind: "main" }),
  };

  const startedAt = wallNow("external");
  const budgetLeft = (): number =>
    maxWaitMs === 0
      ? Number.POSITIVE_INFINITY
      : maxWaitMs - (wallNow("external") - startedAt);
  console.log(
    `Awaiting main's deploy of ${sha.slice(0, 9)} ` +
      `(up to ${maxWaitMs === 0 ? "forever" : `${maxWaitMs / 1000}s`}).`,
  );

  let state = await readState(main, sha);
  let said = "";
  const say = () => {
    const line = describeState(state);
    if (line !== said) console.log(`  ${line}`);
    said = line;
  };
  say();

  // One wake source for every quiet state: a ref or record event, or the
  // heartbeat — which also ends a wait the budget ran out on (so the wait
  // returns at most one heartbeat past --max-wait, still under the caller's
  // 600 s cap at the 480 s default).
  let wake: (() => void) | null = null;
  // A poke that lands while a read runs is kept: the next wait returns at once.
  let dirty = false;
  let lockWait: AbortController | null = null;
  const poke = () => {
    const w = wake;
    wake = null;
    if (w === null) dirty = true;
    else w();
  };
  // Only the two files that move the answer: main's ref and the run's record
  // (main's data dir is written all the time — receipts, logs, profiles).
  const watched = new Set([
    "main",
    basename(worktreeArtifacts.deployRun(main.namespace)),
  ]);
  const watcher = await watchForCommand({
    dirs: [`${main.gitDir}/refs/heads`, worktreeDataDir(main.namespace)],
    depth: "children",
    name: "await-main-deploy",
    debounceMs: 50,
    ceilingMs: 500,
    onChange: (events) => {
      if (events.some((e) => watched.has(basename(e.path)))) poke();
    },
    onLost: () => poke(),
  });
  const heartbeat = setInterval(() => {
    if (budgetLeft() <= 0) lockWait?.abort(new Error("--max-wait reached"));
    poke();
  }, HEARTBEAT_MS);
  try {
    while (!settled(state) && budgetLeft() > 0) {
      if (state.kind === "running") {
        // Push-based: the kernel grants the shared lock when the run ends.
        const abort = new AbortController();
        lockWait = abort;
        try {
          const held = await waitForFlock(
            worktreeArtifacts.deployLock(main.namespace),
            { shared: true, signal: abort.signal },
          );
          await held.release();
        } catch (err) {
          if (!abort.signal.aborted) throw err;
        } finally {
          lockWait = null;
        }
      } else {
        if (dirty) dirty = false;
        else
          await new Promise<void>((r) => {
            wake = r;
          });
      }
      if (budgetLeft() <= 0) break;
      state = await readState(main, sha);
      say();
    }
  } finally {
    clearInterval(heartbeat);
    await watcher.stop();
  }

  if (state.kind === "ok") {
    console.log(
      "\nMain redeployed it. Now open main's app and check it works: it loads, the health " +
        "report has no new attention row, and Debug → Reports holds nothing new.",
    );
    process.exit(AWAIT_EXIT.ended);
  }
  if (state.kind === "failed" || state.kind === "blocked")
    process.exit(AWAIT_EXIT.failed);
  console.log(
    `\nStill not deployed after ${Math.round((wallNow("external") - startedAt) / 1000)}s. ` +
      `This is not a failure — run \`./equin await main-deploy ${sha}\` again.`,
  );
  process.exit(AWAIT_EXIT.stillRunning);
}
