#!/usr/bin/env bun
/**
 * `waitForFlock`'s subprocess — waits for ONE lock file to become holdable and
 * signals its parent, without ever freezing on the blocking flock itself.
 *
 * Spawned by `core/internal/wait.ts` (`waitForFlock`), one per wait: the
 * host-semaphore spawns one per slot during fan-out AND one for the turnstile,
 * single-flight one per joiner. The single lock file to wait on arrives via env
 * (`FLOCK_WAIT_FILE`). Moved here from `packages/host-semaphore/scripts/`.
 *
 * Design — why the flock lives on a WORKER thread, not here:
 *   A synchronous FFI `flock(LOCK_EX)` has no yield point; the thread it runs on is
 *   frozen until the lock frees. If it ran on THIS main thread, an orphaned child
 *   (parent SIGKILLed, so nobody sends SIGTERM) could never observe stdin EOF and
 *   would leak the process — the exact orphan hole the old broker had. So the block
 *   runs on a `node:worker_threads` Worker (`flock-block.ts`) while this main thread
 *   stays responsive to stdin EOF and SIGTERM, guaranteeing the child can always
 *   exit and release its slot. (Measured: EOF-only and SIGTERM both exit cleanly.)
 *
 * Lifecycle:
 *  1. Spawn the worker; it blocks on `flock(LOCK_EX)` and posts "granted".
 *  2. On "granted" → write "granted\n" to stdout (guarding a dead parent).
 *  3. Hold the lock (the worker keeps its fd open) until the parent closes our stdin
 *     (EOF) or sends SIGTERM, then exit. Process exit closes the fd → flock releases.
 *
 * Imports nothing cross-plugin but `repo-root` (a leaf), for the worker's path
 * (`scriptPath`: the checkout's file, or a self-contained bundle's copy), so it
 * stays a standalone, independently-runnable script.
 */
import { scriptPath } from "@plugins/infra/plugins/paths/plugins/repo-root/core";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { Worker } from "node:worker_threads";

// Set once `fail` starts: from then on no grant is relayed, so the parent
// never reads "granted" from a child on its way out without the lock.
let ending = false;

/**
 * End without the lock, telling the parent why: one `failed: <reason>` line on
 * stdout — the pipe it reads until close — written in full before the exit.
 * The parent's `FlockWaitExitedError` carries it. Never throws (it runs from
 * signal and error handlers): a write that fails — the parent gone, most
 * likely — is said on the inherited stderr, and the exit happens regardless.
 */
async function fail(reason: string, code = 1): Promise<never> {
  ending = true;
  const told = await Bun.write(Bun.stdout, `failed: ${reason}\n`).then(
    () => null,
    (err: unknown) => err,
  );
  // Untold, the parent still sees the non-zero exit; the reason, and why it
  // could not be told, go to the inherited stderr (the backend's log).
  if (told !== null) {
    process.stderr.write(
      `flock-wait: failed: ${reason}\n(not reported on stdout: ${describe(told)})\n`,
    );
  }
  process.exit(code);
}

function describe(err: unknown): string {
  return err instanceof Error ? (err.stack ?? err.message) : String(err);
}

// Anything this script did not foresee still ends with a reason.
process.on("uncaughtException", (err) => void fail(describe(err)));

const file =
  process.env.FLOCK_WAIT_FILE ||
  (await fail("FLOCK_WAIT_FILE must be set to one absolute lock-file path"));

// `exclusive` (the default) or `shared` — which flock the worker blocks on.
const mode = process.env.FLOCK_WAIT_MODE ?? "exclusive";
if (mode !== "exclusive" && mode !== "shared") {
  await fail(
    `FLOCK_WAIT_MODE must be "exclusive" or "shared", got ${JSON.stringify(mode)}`,
  );
}

try {
  mkdirSync(dirname(file), { recursive: true });
} catch (err) {
  await fail(describe(err));
}

// The worker does the blocking flock off this main thread. `unref()` so a still-
// blocked worker never keeps our loop alive on its own — the stdin drain below is
// the sole thing keeping us alive, so EOF always wins.
const worker = new Worker(
  scriptPath("plugins/packages/plugins/flock/scripts/flock-block.ts"),
  {
  workerData: { file, shared: mode === "shared" },
});
worker.unref();

// Whether the lock has been relayed as granted: a SIGTERM before that is not a
// release, and must not read as a clean exit.
let granted = false;

worker.on("message", () => {
  if (ending) return; // failing already: the exit releases the lock
  granted = true;
  // The worker holds the lock. Relay the grant. A failed write means the parent
  // died while we waited → exit, which closes the fd and releases the slot. We
  // inspect the error rather than swallow it: a dead-peer write error (EPIPE/EBADF)
  // is the expected race and the right response is to release by exiting; anything
  // else is unexpected and rethrows so it stays loud.
  try {
    process.stdout.write("granted\n");
  } catch (err) {
    const code = (err as NodeJS.ErrnoException | undefined)?.code;
    if (
      code === "EPIPE" ||
      code === "EBADF" ||
      code === "ERR_STREAM_DESTROYED"
    ) {
      process.exit(0);
    }
    throw err;
  }
});

// A worker error is unexpected (e.g. dlopen/open/flock failure) → fail loudly.
worker.on("error", (err) => void fail(describe(err)));

// SIGTERM after the grant is the parent's release → exit 0, which closes the
// fd. Before it, nobody we answer to asked for anything (the parent kills a
// pending wait with SIGKILL): say so and exit 143 (128 + SIGTERM), so the
// parent's wait fails with that reason rather than an unexplained EOF.
process.on("SIGTERM", () => {
  if (granted) process.exit(0);
  void fail("SIGTERM while still waiting for the lock", 143);
});

// Hold the slot until the parent closes our stdin (EOF). The parent never writes to
// stdin — closing it is the release signal (parent died or called stdin.end()).
// Draining to EOF then exiting closes the fd → flock auto-releases.
for await (const _chunk of Bun.stdin.stream()) {
  // Parent never writes; we only wait for the stream to close.
}
// A `fail` in flight exits with its own code once its reason is written.
if (!ending) process.exit(0);
