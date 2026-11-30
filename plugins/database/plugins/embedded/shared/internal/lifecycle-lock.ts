import { mkdir, open } from "node:fs/promises";
import { readFile } from "@plugins/packages/plugins/timed-fs/core";
import { join } from "node:path";
import { z } from "zod";
import { flockTry } from "@plugins/packages/plugins/flock/core";

/**
 * The cluster's lifecycle lock: one holder at a time may start the cluster,
 * move its pointer or swap its data dir (a major upgrade). An exclusive
 * `flock` on `postgres/lifecycle.lock`, taken NON-blocking — a start meeting a
 * held lock fails at once, naming the holder, rather than waiting out an
 * upgrade inside the gateway's bounded start command. The kernel drops it when
 * its holder dies, so it is never stale.
 *
 * The file is opened close-on-exec (Bun's `open` does), so a postmaster a
 * holder starts never inherits the lock (`lifecycle-lock.test.ts`).
 */
export const LIFECYCLE_LOCK_FILE = "lifecycle.lock";

/** Who holds the lock, written into the file by its holder. */
const Holder = z.object({ pid: z.number(), what: z.string() });
type Holder = z.infer<typeof Holder>;

export type ClusterLifecycleLock =
  | { kind: "held"; release: () => Promise<void> }
  | { kind: "busy"; holder: Holder | null };

/**
 * Take the lock under `pgDir` for `what` (said to whoever finds it held:
 * "a start of the cluster", "PostgreSQL major upgrade 18 → 19"). `busy` names
 * the holder from the file, or null when it has not written itself yet.
 */
export async function takeClusterLifecycleLock(
  pgDir: string,
  what: string,
): Promise<ClusterLifecycleLock> {
  await mkdir(pgDir, { recursive: true });
  const path = join(pgDir, LIFECYCLE_LOCK_FILE);
  // "a", never "w": opening must not truncate what the current holder wrote.
  const file = await open(path, "a");
  if (!flockTry(file.fd)) {
    await file.close();
    return { kind: "busy", holder: await readHolder(path) };
  }
  await file.truncate(0);
  await file.write(JSON.stringify({ pid: process.pid, what } satisfies Holder));
  return { kind: "held", release: () => file.close() };
}

/** The error a start throws when the lock is busy: it names who holds it. */
export function lifecycleLockBusyMessage(holder: Holder | null): string {
  if (holder === null) {
    return "pg: the cluster lifecycle lock is held by a process that has not said what it is doing yet — not starting; re-run the start";
  }
  return `pg: ${holder.what} in progress (pid ${holder.pid}) holds the cluster lifecycle lock — not starting the cluster under it; the start runs again once it is done`;
}

async function readHolder(path: string): Promise<Holder | null> {
  const text = await readFile(path, "utf-8");
  if (text === "") return null;
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch (err) {
    // A holder mid-write (truncated, not yet written): not known yet.
    if (err instanceof SyntaxError) return null;
    throw err;
  }
  return Holder.parse(json);
}
