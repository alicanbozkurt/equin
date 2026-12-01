import type { TestFileDayRow } from "../../core";

const DAY_MS = 24 * 60 * 60 * 1000;

/** One file's speed per UTC day, oldest first, ready to chart. */
export interface FileSpeedSeries {
  /** Each UTC day's start, from the file's first recorded day through today. */
  days: Date[];
  /** Fastest passing run of the day, in seconds; null = no passing run. */
  fastest: (number | null)[];
  /** Mean of the day's passing runs, in seconds; null = no passing run. */
  mean: (number | null)[];
}

/**
 * The file's days as a continuous UTC-day axis: a day it did not pass on is a
 * gap (null), never 0 — it was not fast, it has no time. Empty when no day is
 * recorded.
 */
export function fileSpeedSeries(
  rows: readonly TestFileDayRow[],
  now: Date,
): FileSpeedSeries {
  const out: FileSpeedSeries = { days: [], fastest: [], mean: [] };
  if (rows.length === 0) return out;
  const byDay = new Map(rows.map((r) => [r.day.getTime(), r]));
  const first = Math.min(...byDay.keys());
  const today = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate(),
  );
  for (let t = first; t <= today; t += DAY_MS) {
    const r = byDay.get(t);
    out.days.push(new Date(t));
    const passed = r !== undefined && r.passed > 0 && r.minMs !== null;
    out.fastest.push(passed ? r.minMs! / 1000 : null);
    out.mean.push(
      passed && r.sumMs !== null ? r.sumMs / r.passed / 1000 : null,
    );
  }
  return out;
}
