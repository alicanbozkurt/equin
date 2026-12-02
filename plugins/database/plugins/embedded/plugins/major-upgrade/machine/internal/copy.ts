import { mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { readdir } from "@plugins/packages/plugins/timed-fs/core";
import { spawnCaptured } from "@plugins/infra/plugins/spawn/core";
import type { CopyMode } from "../../core";
import { forEachLimited, runTool } from "./tool";

/** One `cp` of a top-level entry or one database's dir: a wedge-breaker, far above a clone's seconds. */
const COPY_ENTRY_TIMEOUT_MS = 60 * 60_000;

/**
 * Copy the stopped cluster's data dir `from` into `to`, in parallel: one `cp`
 * per top-level entry and one per database dir under `base/`. pg_upgrade's own
 * transfer runs one tablespace at a time, file after file (P0: ~150 s for
 * 136k files); a clone per database dir across every core took 20–29 s.
 *
 * `clone` makes copy-on-write clones (APFS `cp -c`, `cp --reflink=always` on a
 * reflink filesystem), so the copy costs metadata only; `copy` copies bytes.
 * `from` is only read: it stays the rollback.
 */
export async function copyDataDir(
  from: string,
  to: string,
  mode: CopyMode,
  jobs: number,
): Promise<void> {
  await rm(to, { recursive: true, force: true });
  // Postgres refuses a data dir readable by others.
  await mkdir(to, { mode: 0o700 });
  await mkdir(join(to, "base"), { mode: 0o700 });
  const units: Array<{ src: string; dst: string }> = [];
  for (const name of await readdir(from)) {
    if (name === "base") continue;
    units.push({ src: join(from, name), dst: join(to, name) });
  }
  for (const name of await readdir(join(from, "base"))) {
    units.push({ src: join(from, "base", name), dst: join(to, "base", name) });
  }
  const argv = copyArgv(mode);
  await forEachLimited(units, jobs, async ({ src, dst }) => {
    await runTool("copy", [...argv, src, dst], {
      timeoutMs: COPY_ENTRY_TIMEOUT_MS,
    });
  });
}

/** The `cp` that makes one unit's copy, preserving modes and times. */
function copyArgv(mode: CopyMode): string[] {
  if (process.platform === "darwin") {
    return mode === "clone" ? ["cp", "-c", "-R", "-p"] : ["cp", "-R", "-p"];
  }
  return mode === "clone" ? ["cp", "-a", "--reflink=always"] : ["cp", "-a"];
}

/**
 * Whether files in `dir` can be cloned: one small file cloned the way
 * `copyDataDir` would. Read from the filesystem itself, never from its name.
 */
export async function canCloneIn(dir: string): Promise<boolean> {
  const probe = join(dir, `.clone-probe.${process.pid}`);
  await writeFile(probe, "clone probe\n");
  try {
    const argv = copyArgv("clone");
    const r = await spawnCaptured([...argv, probe, `${probe}.copy`], {
      timeoutMs: 30_000,
      mergeStderr: true,
    });
    return r.exitCode === 0 && !r.timedOut;
  } finally {
    await rm(probe, { force: true });
    await rm(`${probe}.copy`, { force: true });
  }
}
