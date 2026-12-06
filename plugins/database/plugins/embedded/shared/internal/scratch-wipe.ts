/**
 * Whether the scratch cluster's start must wipe its data instead of starting
 * it — and why, for its log line. Pure: the facts are read by the start
 * script.
 *
 * The scratch cluster runs with `fsync = off` (`scratchServerSettings`):
 * across a Postgres crash its writes are safe in the OS page cache and
 * recovery replays WAL as usual, but across an OS crash (kernel panic, power
 * loss) pages it never wrote to disk are simply gone, and the cluster may be
 * silently corrupt. So the one question is whether the OS went down under a
 * running postmaster:
 *
 * - a `postmaster.pid` left behind (Postgres removes it on every clean
 *   shutdown, an OS shutdown's included) that is older than the machine's
 *   boot: the postmaster was running when the OS went down → wipe.
 * - a stale one newer than the boot: the postmaster died (killed, crashed)
 *   with the OS up → nothing lost, start as usual.
 *
 * And it never runs another major: a cluster of a major other than the one
 * main declares is re-initialized, not upgraded — every database in it is a
 * re-copy away (the major upgrade moves only the durable cluster).
 */
export type ScratchWipe = { wipe: false } | { wipe: true; reason: string };

export function scratchWipe(facts: {
  /** The cluster's major on disk, or null when there is no cluster yet. */
  readonly major: number | null;
  readonly declaredMajor: number;
  /** The mtime of a `postmaster.pid` no live postmaster holds, or null when there is none. */
  readonly stalePidFileMtimeMs: number | null;
  readonly bootedAtMs: number;
}): ScratchWipe {
  if (facts.major === null) return { wipe: false };
  if (facts.major !== facts.declaredMajor) {
    return {
      wipe: true,
      reason: `the scratch cluster is PostgreSQL ${facts.major} and main declares ${facts.declaredMajor}: re-initialized, never upgraded`,
    };
  }
  if (
    facts.stalePidFileMtimeMs !== null &&
    facts.stalePidFileMtimeMs < facts.bootedAtMs
  ) {
    return {
      wipe: true,
      reason:
        `its postmaster was running when the machine went down (postmaster.pid from ` +
        `${new Date(facts.stalePidFileMtimeMs).toISOString()}, machine booted ` +
        `${new Date(facts.bootedAtMs).toISOString()}): with fsync off its data cannot be trusted`,
    };
  }
  return { wipe: false };
}
