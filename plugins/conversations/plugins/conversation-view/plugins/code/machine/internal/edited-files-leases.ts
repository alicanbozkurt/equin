import { mkdir, rename, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { z } from "zod";
import { createCoalescer } from "@plugins/packages/plugins/coalesce/core";
import { readFile } from "@plugins/packages/plugins/timed-fs/core";
import type { LeaseRecord } from "@plugins/packages/plugins/watched-memo/core";
import { wallNow } from "@plugins/packages/plugins/deadline/core";
import { worktreeDataDir } from "@plugins/infra/plugins/paths/server";
import { runtimeNamespace } from "@plugins/infra/plugins/runtime-identity/core";

// The edited-files memo's leases, kept across this backend's restarts: saved
// on every change (`onEditedFilesLeasesChange`, from this plugin's onReady)
// to one small JSON file in the namespace's data dir, and read back by the
// next process's `edited-files.restore-leases` warm-up.
//
// Why: the leases (a checkout viewed in the last 10 min, or whose agent just
// ended a turn) lived in process memory, and main's backend restarts every
// 5–15 min on a busy day (~90 boots on 2026-12-01). So most of them were gone
// by the time the person came back, and 11 of the 15 person-waited
// edited-files loads after 04:00 UTC that day came 5–463 s after a boot
// (report-1795772285-py2gf3).
//
// The old and the new backend overlap at a switch, and both save: a save
// MERGES with what is on disk — one record per key, the latest end winning,
// expired ones dropped — so neither clobbers the other's leases. A record this
// process no longer holds (a reader took the key) stays until it expires;
// restore skips a key held at the time, and a stale one costs at most one
// lease of the bounded set. A lost race between the two writers' read and
// rename loses a hint, never a value: the next lease change writes again.

const FILE = "edited-files-leases.json";

const RecordsSchema = z.array(
  z.object({
    key: z.string(),
    kind: z.enum(["left", "warm"]),
    until: z.number(),
  }),
);

function leasesFile(): string {
  return join(worktreeDataDir(runtimeNamespace()), FILE);
}

async function readRecords(file: string): Promise<LeaseRecord[]> {
  let text: string;
  try {
    text = await readFile(file, "utf8");
  } catch (err) {
    // No file yet: no process saved a lease in this namespace.
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw err;
  }
  return RecordsSchema.parse(JSON.parse(text));
}

/** Merge: one record per key, the latest end winning, the expired dropped. */
export function mergeLeaseRecords(
  saved: readonly LeaseRecord[],
  held: readonly LeaseRecord[],
  now: number,
): LeaseRecord[] {
  const byKey = new Map<string, LeaseRecord>();
  for (const r of [...saved, ...held]) {
    if (r.until <= now) continue;
    const seen = byKey.get(r.key);
    if (seen === undefined || seen.until < r.until) byKey.set(r.key, r);
  }
  return [...byKey.values()];
}

export interface LeasesFileStore {
  load(): Promise<LeaseRecord[]>;
  /** Merge `records` (this process's leases now) into the file. */
  save(records: readonly LeaseRecord[]): Promise<void>;
}

/** The leases file store, `file` resolved on first use (the namespace is declared by then). */
export function createLeasesFileStore(
  file: () => string = leasesFile,
): LeasesFileStore {
  let latest: readonly LeaseRecord[] = [];
  // One write at a time per process (its temp name is per pid), the newest
  // set folded into the trailing one.
  const writes = createCoalescer({
    name: "edited-files-leases",
    run: async () => {
      const path = file();
      const merged = mergeLeaseRecords(
        await readRecords(path),
        latest,
        // A lease's end is a wall instant another process judges.
        wallNow("expiry"),
      );
      await mkdir(dirname(path), { recursive: true });
      const tmp = `${path}.${process.pid}.tmp`;
      await writeFile(tmp, JSON.stringify(merged));
      await rename(tmp, path);
    },
  });
  return {
    load: () => readRecords(file()),
    save: (records) => {
      latest = records;
      return writes.run();
    },
  };
}
