import type { FailureMark } from "./records";
import { estimateWindowSeconds } from "./estimate";

/**
 * How the upgrade makes the throwaway copy of the old data dir that
 * `pg_upgrade --swap` then consumes (the old dir itself is never modified):
 *
 * - `clone` — copy-on-write clones (APFS `cp -c`, a reflink on btrfs / xfs):
 *   metadata only, so it costs little space and runs in parallel per database
 *   directory (P0: 136k files in 20–29 s on 18 cores).
 * - `copy` — a full byte copy, where the filesystem cannot clone: as much free
 *   space again as the data, and time proportional to its size.
 */
export type CopyMode = "clone" | "copy";

/** What the plan reads from the machine; gathered by the upgrader, never here. */
export interface PlanFacts {
  /** The live cluster's major (its data dir's `PG_VERSION`), or null when no cluster exists yet. */
  clusterMajor: number | null;
  /** The major main declares (`PG_MAJOR`). */
  declaredMajor: number;
  /** A failed or reverted upgrade's mark: no automatic retry while it stands. */
  failureMark: FailureMark | null;
  /** The tools each side lacks (`pg_upgrade`'s bin-dir set), by side; empty when complete. */
  missingTools: { from: string[]; to: string[] };
  /** Whether the data dir's filesystem clones files (copy-on-write). */
  canClone: boolean;
  /** Free bytes on the data dir's filesystem. */
  freeBytes: number;
  /** The old data dir's size on disk. */
  dataBytes: number;
  /** Connectable databases in the cluster (what the window's length scales with). */
  databases: number;
  /** CPU cores: pg_upgrade's `--jobs`, the copy's and the fixups' parallelism. */
  cores: number;
}

export type UpgradePlan =
  | { kind: "current"; major: number | null }
  | { kind: "blocked"; from: number; to: number; why: string }
  | {
      kind: "upgrade";
      from: number;
      to: number;
      mode: CopyMode;
      jobs: number;
      databases: number;
      /** The window's expected length, from the database count (and the data size for a byte copy). */
      estimateSeconds: number;
    };

/** Free space a clone-mode upgrade asks for: the new catalogs and WAL, plus margin. */
export function cloneSpaceNeeded(dataBytes: number): number {
  return Math.max(GIB, Math.ceil(dataBytes * 0.1));
}

/** Free space a byte-copy upgrade asks for: the whole copy, plus 20 %. */
export function copySpaceNeeded(dataBytes: number): number {
  return Math.ceil(dataBytes * 1.2);
}

const GIB = 1024 ** 3;

/**
 * Whether the cluster needs a major upgrade, and if so how — or why it cannot
 * have one. Pure: every fact is gathered by the caller (`PlanFacts`).
 *
 * - `current`: no cluster yet (the start initdb's one of the declared major),
 *   or the cluster is on the declared major.
 * - `blocked`: an upgrade is due but must not run on its own — a failure mark
 *   stands, the gap is more than one major (main declares binaries only for
 *   the current and the previous major), a tool is missing, or the disk is too
 *   full. `why` says it in words, with what to do.
 * - `upgrade`: from → to, the copy mode, and the window's estimate.
 */
export function planMajorUpgrade(facts: PlanFacts): UpgradePlan {
  const from = facts.clusterMajor;
  const to = facts.declaredMajor;
  if (from === null || from === to) return { kind: "current", major: from };
  if (from > to) {
    return {
      kind: "blocked",
      from,
      to,
      why:
        `the cluster is PostgreSQL ${from}, newer than the ${to} main declares: ` +
        `a data dir is never downgraded. Main went back a major — declare PostgreSQL ${from} again.`,
    };
  }
  if (facts.failureMark !== null) {
    const m = facts.failureMark;
    return {
      kind: "blocked",
      from,
      to,
      why:
        m.step === "reverted"
          ? `the upgrade to PostgreSQL ${m.to} was reverted on ${m.at} (${m.error}). ` +
            "It does not run again on its own: `./equin db upgrade --retry` runs it again."
          : `the upgrade ${m.from} → ${m.to} failed on ${m.at} at step "${m.step}": ${firstLine(m.error)}. ` +
            "The cluster stayed on its major. Fix the cause, then `./equin db upgrade --retry`.",
    };
  }
  if (to - from > 1) {
    return {
      kind: "blocked",
      from,
      to,
      why:
        `the cluster is PostgreSQL ${from}, ${to - from} majors behind the ${to} main declares: ` +
        `main carries binaries only for ${to} and ${to - 1}, and pg_upgrade needs the old major's. ` +
        `Upgrade it by hand: pg_upgrade from PostgreSQL ${from} binaries into a data-pg${to} beside it, ` +
        `then point postgres/current at it.`,
    };
  }
  const missing = [
    ...facts.missingTools.from.map((t) => `${t} (PostgreSQL ${from})`),
    ...facts.missingTools.to.map((t) => `${t} (PostgreSQL ${to})`),
  ];
  if (missing.length > 0) {
    return {
      kind: "blocked",
      from,
      to,
      why: `pg_upgrade needs tools this install does not have: ${missing.join(", ")}.`,
    };
  }
  const mode: CopyMode = facts.canClone ? "clone" : "copy";
  const needed =
    mode === "clone"
      ? cloneSpaceNeeded(facts.dataBytes)
      : copySpaceNeeded(facts.dataBytes);
  if (facts.freeBytes < needed) {
    return {
      kind: "blocked",
      from,
      to,
      why:
        `not enough free disk space: the upgrade needs ${formatBytes(needed)} free ` +
        (mode === "clone"
          ? "(the new catalogs and WAL beside cloned data files)"
          : `(a full copy of the ${formatBytes(facts.dataBytes)} data dir — this filesystem cannot clone files — plus 20 %)`) +
        `, and the disk has ${formatBytes(facts.freeBytes)}. Free ${formatBytes(needed - facts.freeBytes)}, then \`./equin db upgrade\`.`,
    };
  }
  const jobs = Math.max(1, facts.cores);
  return {
    kind: "upgrade",
    from,
    to,
    mode,
    jobs,
    databases: facts.databases,
    estimateSeconds: estimateWindowSeconds({
      databases: facts.databases,
      dataBytes: facts.dataBytes,
      mode,
    }),
  };
}

export function formatBytes(n: number): string {
  if (n >= GIB) return `${(n / GIB).toFixed(1)} GB`;
  return `${Math.ceil(n / 1024 ** 2)} MB`;
}

function firstLine(text: string): string {
  return text.split("\n", 1)[0] ?? "";
}
