import {
  asAppPath,
  joinAppPath,
  type AppPath,
} from "@plugins/infra/plugins/host-fs/plugins/user-path/core";
import { mkdtemp, rename, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import {
  openOwnedFd,
  type OwnedFd,
} from "@plugins/packages/plugins/owned-fd/core";
import { readdir } from "@plugins/packages/plugins/timed-fs/core";
import {
  flockTry,
  holdParentLifeline,
  type ParentLifeline,
} from "@plugins/packages/plugins/flock/core";

/**
 * Where a spawn's files live: ONE scratch folder per process (per JS realm —
 * a worker thread has its own), `$TMPDIR/sg-spawns-<pid>-XXXXXX`, made on the
 * first spawn and holding numbered slots — `<n>.out`, `<n>.err`, `<n>.in`,
 * `<n>.peak-footprint.json` — whose names spawns reuse, one spawn per slot at
 * a time.
 *
 * Why not a folder per spawn: every `spawnCaptured` on the machine used to
 * `mkdtemp` its own `sg-spawn-*` folder and remove it, ~500 folders a minute
 * (2026-12-02: 499 of `/private/tmp`'s ~575 entry changes a minute), each a new
 * set of paths in fseventsd's event table — the table whose cap, once filled
 * by distinct paths, left fseventsd stuck at 4.6 GB on 2026-11-30
 * (research/2026-11-30-global-fseventsd-unique-path-churn.md). With slots, a
 * spawn creates and removes its out / err files under names the process has
 * used before, and `/tmp` itself sees one folder per process.
 *
 * The files are still created fresh per spawn and removed after it, never
 * truncated and reused: a grandchild the child left running (a detached
 * `git gc`) keeps the child's stdout open, and must write into a removed file
 * rather than into the next spawn's output.
 *
 * The child's lifeline (`holdParentLifeline`) is its own `<n>.out`, locked
 * through a read-only descriptor of ours the child does not inherit, and named
 * to the child with its inode, so a late child that finds a later spawn's file
 * at the reused path reads its own lifeline as gone.
 *
 * Crash safety: the folder's `owner` file is flock'ed for as long as the
 * process lives (the kernel drops the lock however it dies), and the folder
 * only appears under its `sg-spawns-` name once that lock is held: it is made
 * as `.sg-spawns-new-*` and renamed. Nothing removes a folder at exit (an
 * exit hook could only do it synchronously, on a backend's module): each new
 * scratch folder first sweeps every `sg-spawns-*` folder whose owner lock is
 * free (its process is gone), so a dead process's folder lasts until the next
 * process on the machine spawns.
 */
const PREFIX = "sg-spawns-";

interface Scratch {
  dir: AppPath;
  /** Slots given back: a stack, so the most recently used names come first. */
  free: number[];
  next: number;
}

let scratch: Promise<Scratch> | undefined;

/** One spawn's files, in a slot no other spawn of this process holds. */
export interface SpawnFiles {
  /** The child's stdout file, freshly created, open for writing. */
  out: OwnedFd;
  outPath: AppPath;
  errPath: AppPath;
  inPath: AppPath;
  peakPath: AppPath;
  /** Held on `outPath` until `release()`. */
  lifeline: ParentLifeline;
  /**
   * Drop the lifeline, remove the slot's files and give the slot back. The
   * caller closes `out` (and any descriptor it opened) first.
   */
  release(): Promise<void>;
}

export async function claimSpawnFiles(): Promise<SpawnFiles> {
  const current = (scratch ??= openScratch().catch((err: unknown) => {
    // A failed open is not memoized: the next spawn tries again.
    scratch = undefined;
    throw err;
  }));
  const s = await current;
  const n = s.free.pop() ?? s.next++;
  const path = (name: string) => joinAppPath(s.dir, `${n}.${name}`);
  const outPath = path("out");
  const errPath = path("err");
  const inPath = path("in");
  const peakPath = path("peak-footprint.json");
  const removeFiles = () =>
    Promise.all(
      [outPath, errPath, inPath, peakPath].map((p) => rm(p, { force: true })),
    );
  let out: OwnedFd;
  try {
    out = await openOwnedFd(outPath, "w");
  } catch (err) {
    s.free.push(n);
    if ((err as NodeJS.ErrnoException).code === "ENOENT") {
      // The folder is gone under a live process (a tmp cleaner): start a new
      // one on the next spawn, and fail this one loudly.
      if (scratch === current) scratch = undefined;
      throw new Error(
        `spawn scratch: ${s.dir} was removed while this process used it`,
        { cause: err },
      );
    }
    throw err;
  }
  let lifeline: ParentLifeline;
  try {
    lifeline = await holdParentLifeline(outPath);
  } catch (err) {
    out.close();
    await removeFiles();
    s.free.push(n);
    throw err;
  }
  return {
    out,
    outPath,
    errPath,
    inPath,
    peakPath,
    lifeline,
    release: async () => {
      lifeline.release();
      // A slot whose files could not be removed is not handed out again.
      await removeFiles();
      s.free.push(n);
    },
  };
}

async function openScratch(): Promise<Scratch> {
  // Before anything of ours exists, so a sweep that throws leaves nothing.
  await sweepDeadScratch();
  const staging = asAppPath(
    await mkdtemp(join(tmpdir(), `.${PREFIX}new-${process.pid}-`)),
  );
  const owner = await openOwnedFd(joinAppPath(staging, "owner"), "w");
  if (!flockTry(owner.fd)) {
    owner.close();
    await rm(staging, { recursive: true, force: true });
    throw new Error(`spawn scratch: could not lock fresh ${staging}/owner`);
  }
  // Locked first, named second: a sweep never sees a live folder unlocked.
  // `owner` stays open for the process's life — its lock is the folder's
  // liveness for every other process's sweep. (A worker thread's realm ends
  // before its process: its folder stays, locked, until the process dies.)
  const dir = joinAppPath(
    asAppPath(tmpdir()),
    `${PREFIX}${basename(staging).slice(`.${PREFIX}new-`.length)}`,
  );
  await rename(staging, dir);
  return { dir, free: [], next: 0 };
}

/**
 * Remove the scratch folders of processes that are gone: every `sg-spawns-*`
 * folder whose `owner` lock we can take. A folder we may not open (another
 * account's: mkdtemp makes it 0700) is not ours to sweep. Exported for tests.
 */
export async function sweepDeadScratch(): Promise<void> {
  const root = asAppPath(tmpdir());
  for (const name of await readdir(root)) {
    if (!name.startsWith(PREFIX)) continue;
    const dir = joinAppPath(root, name);
    let lock: OwnedFd;
    try {
      lock = await openOwnedFd(joinAppPath(dir, "owner"), "r");
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      // Gone (another sweep removed it first), or not ours.
      if (code === "ENOENT" || code === "EACCES" || code === "EPERM") continue;
      throw err;
    }
    try {
      if (flockTry(lock.fd)) await rm(dir, { recursive: true, force: true });
    } finally {
      lock.close();
    }
  }
}
