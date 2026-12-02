import { scriptPath } from "@plugins/infra/plugins/paths/plugins/repo-root/core";
import { fstat } from "node:fs";
import { Worker } from "node:worker_threads";
import {
  envEntries,
  readEnv,
  unsetEnv,
} from "@plugins/infra/plugins/launcher/plugins/env-names/core";
import type { AppPath } from "@plugins/infra/plugins/host-fs/plugins/user-path/core";
import { openOwnedFd } from "@plugins/packages/plugins/owned-fd/core";
import { flockTry } from "./flock";

// The PARENT_LIFELINE variable is what a parent hands its child the lifeline
// path in: `holdParentLifeline` (the spawner) writes it, `exitWithParent` (the
// child) reads it.

/** A lifeline the parent holds for one child. */
export interface ParentLifeline {
  /** Merge into the child's environment. */
  env: Record<string, string>;
  /** Drop the lock. Call once the child has exited. */
  release(): void;
}

/**
 * Parent half: hold an EXCLUSIVE flock on the existing file at `path` until
 * `release()` — or until this process dies, SIGKILL included, when the kernel
 * drops it. A child that called `exitWithParent()` dies the moment it is gone.
 *
 * The lock is taken through a descriptor of its own (opened read-only, so the
 * file is never written), so `path` may be any file private to this one spawn —
 * `infra/spawn` uses the child's own stdout file. Never a descriptor the child
 * inherits: a lock on a description the child shares would outlive us in it.
 *
 * The handed-down value names the file's inode as well as its path
 * (`<inode>:<path>`): a spawner reuses its file NAMES (infra/spawn's scratch
 * slots), so a late child that opens the path after its own spawn's file was
 * removed may find a later spawn's file there. `lifeline-block.ts` reads a
 * different inode as "my parent's lifeline is gone", as it reads a missing file.
 *
 * `path` must be private to this spawn and freshly created, so the
 * non-blocking acquire cannot meet a competitor; failing it means the fd is
 * broken, and that throws rather than spawning an unguarded child.
 */
export async function holdParentLifeline(
  path: AppPath,
): Promise<ParentLifeline> {
  const lock = await openOwnedFd(path, "r");
  if (!flockTry(lock.fd)) {
    lock.close();
    throw new Error(`holdParentLifeline: could not lock fresh file ${path}`);
  }
  let inode: bigint;
  try {
    inode = await new Promise<bigint>((resolve, reject) =>
      fstat(lock.fd, { bigint: true }, (err, st) =>
        err ? reject(err) : resolve(st.ino),
      ),
    );
  } catch (err) {
    lock.close();
    throw err;
  }
  return {
    env: envEntries({ PARENT_LIFELINE: `${inode}:${path}` }),
    release: () => lock.close(),
  };
}

/**
 * Child half: make this process die with the parent that spawned it through
 * `infra/spawn`, even when that parent is SIGKILLed and runs no cleanup.
 *
 * Arms a worker thread that blocks on the parent's lifeline lock and SIGKILLs
 * this process once the lock is free (`scripts/lifeline-block.ts`). Works while
 * the main thread is stuck in synchronous work — that is the case it exists for.
 *
 * A no-op when no lifeline was handed down (run by hand, or by a spawner
 * outside the chokepoint), so a script stays runnable standalone.
 *
 * The worker is unref'd, but it parks in a blocking FFI call: end the process
 * with an explicit `process.exit()` rather than by draining the event loop.
 */
export function exitWithParent(): void {
  const lifeline = readEnv("PARENT_LIFELINE");
  if (!lifeline) return;
  // A grandchild must not inherit OUR parent's lifeline: it is guarded by its
  // own spawn's lifeline, or by nothing.
  unsetEnv("PARENT_LIFELINE");
  const worker = new Worker(
    scriptPath("plugins/packages/plugins/flock/scripts/lifeline-block.ts"),
    { workerData: { lifeline } },
  );
  worker.unref();
  worker.on("error", (err) => {
    throw err;
  });
}
