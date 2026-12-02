import type { CopyMode } from "./plan";

/**
 * The window's expected length: how long equin is offline during a major
 * upgrade. It scales with the NUMBER OF DATABASES, not the data size (P0,
 * `research/2026-11-30-global-postgres-major-upgrade.md` "P0 measurements"):
 * pg_upgrade dumps and restores each database's schema, and every relation
 * file is one more file to clone.
 *
 * Measured on main's cluster (79 databases, 24 GB, 136k files, 18 cores,
 * under load 31–38): the parallel clone 20–29 s, `pg_upgrade --swap --jobs 18`
 * 114 s — about 1.8 s per database for both; one database alone: about 5 s.
 * The fixed part is the stop, the start on the new binaries and the backends'
 * restart. The parallel fixups add well under a second per database.
 * Rounded up, so the notice errs long.
 */
const FIXED_SECONDS = 30;
const SECONDS_PER_DATABASE = 2;
/** A byte copy's throughput, conservatively (an SSD's sequential copy is faster). */
const COPY_BYTES_PER_SECOND = 300 * 1024 ** 2;

export function estimateWindowSeconds(input: {
  databases: number;
  dataBytes: number;
  mode: CopyMode;
}): number {
  const copy =
    input.mode === "copy" ? input.dataBytes / COPY_BYTES_PER_SECOND : 0;
  return Math.ceil(
    FIXED_SECONDS + SECONDS_PER_DATABASE * input.databases + copy,
  );
}

/** The estimate in words, as the held page and the notices say it: "about 3 minutes". */
export function describeDowntime(seconds: number): string {
  if (seconds < 90) return "about a minute";
  return `about ${Math.ceil(seconds / 60)} minutes`;
}
