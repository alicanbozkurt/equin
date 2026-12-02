// Pure halves of the maintenance run: reading `git count-objects -v`, and the
// two judgements made on what git and the disk said.

/** The object store's shape, as `git count-objects -v` reports it. */
export interface ObjectStoreCounts {
  /** Loose objects: one file each under objects/xx/. */
  loose: number;
  /** Disk used by loose objects, KiB. */
  looseKiB: number;
  packs: number;
  /** Disk used by packs, KiB. */
  packKiB: number;
  /** Files in the object store that are no object nor pack (a killed run's temp packs). */
  garbage: number;
  garbageKiB: number;
}

const FIELDS = {
  count: "loose",
  size: "looseKiB",
  packs: "packs",
  "size-pack": "packKiB",
  garbage: "garbage",
  "size-garbage": "garbageKiB",
} as const satisfies Record<string, keyof ObjectStoreCounts>;

/** Parse `git count-objects -v`; throws when a field is missing or not a number. */
export function parseCountObjects(text: string): ObjectStoreCounts {
  const seen = new Map<string, number>();
  for (const line of text.split("\n")) {
    const m = /^([a-z-]+): (\d+)$/.exec(line.trim());
    if (m) seen.set(m[1]!, Number(m[2]));
  }
  const out: Partial<ObjectStoreCounts> = {};
  for (const [field, key] of Object.entries(FIELDS)) {
    const value = seen.get(field);
    if (value === undefined) {
      throw new Error(
        `git count-objects -v: no "${field}" line in its output:\n${text}`,
      );
    }
    out[key] = value;
  }
  return out as ObjectStoreCounts;
}

export function describeCounts(c: ObjectStoreCounts): string {
  const mib = (kib: number) => `${(kib / 1024).toFixed(0)} MiB`;
  return `${c.loose} loose objects (${mib(c.looseKiB)}), ${c.packs} packs (${mib(c.packKiB)})`;
}

/**
 * Whether a live process holds a git lock file, from `lsof -w -F pa <path>`
 * (one `p<pid>` line per process, then per descriptor `f<fd>` and
 * `a<access>`: r, w or u for read-write). git keeps a lock's descriptor open,
 * read-write (`3u`), for as long as it holds it — so a lock file no process has
 * open for writing is one a killed holder left: a fact read from the kernel,
 * never guessed from the file's age (a run can sleep with the machine, or
 * outlive the process that started it). Read-only openers do not count: the
 * gateway's and backends' file watchers keep descriptors on files under `.git`
 * (seen 2026-12-02: `gateway … 522r`). lsof exits 1 with no output when
 * nobody has the file open; anything else unexpected is `unknown`, which the
 * caller throws on.
 */
export function judgeLockHolders(r: {
  exitCode: number;
  stdout: string;
  stderr: string;
}): { kind: "held"; pids: string[] } | { kind: "free" } | { kind: "unknown" } {
  if (r.exitCode === 1 && r.stdout.trim() === "" && r.stderr.trim() === "") {
    return { kind: "free" };
  }
  if (r.exitCode !== 0) return { kind: "unknown" };
  const writers = new Set<string>();
  let pid: string | null = null;
  let sawAccess = false;
  for (const line of r.stdout.split("\n")) {
    if (line === "") continue;
    const field = line[0];
    const value = line.slice(1);
    if (field === "p") pid = value;
    else if (field === "a") {
      if (pid === null) return { kind: "unknown" };
      sawAccess = true;
      if (value === "w" || value === "u") writers.add(pid);
    } else if (field !== "f") return { kind: "unknown" };
  }
  if (!sawAccess) return { kind: "unknown" };
  return writers.size > 0
    ? { kind: "held", pids: [...writers] }
    : { kind: "free" };
}

/**
 * git's own words when `git maintenance run` found the lock taken (exit 0):
 * "warning: lock file '…/objects/maintenance' exists, skipping maintenance".
 */
export function maintenanceWasSkipped(output: string): boolean {
  return /lock file '.*' exists, skipping maintenance/.test(output);
}
