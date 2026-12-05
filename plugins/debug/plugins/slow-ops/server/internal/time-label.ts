import type { SlowOpReportPayload } from "../../core";
import { UNATTRIBUTED_LAYER } from "../../shared/endpoints";

/** What each awaited kind is called in a title. */
const AWAITED_NAMES: Readonly<Record<string, string>> = {
  db: "awaiting DB",
  io: "awaiting I/O",
};

/**
 * An own time's parts, each named for what it was: `1000ms CPU + 3000ms
 * stalled off-CPU + 23072ms awaiting DB (2000ms of the CPU and stalls also
 * credited to other ops)`. Stalls are their own part, never grouped with CPU
 * under one "on thread" figure: a descheduled thread was not running the op.
 * CPU is always named, even at 0, so a report that is all database reads as
 * such; other zero parts are left out; awaited kinds are largest first.
 */
export function ownSplitLabel(
  s: NonNullable<SlowOpReportPayload["ownSplit"]>,
): string {
  const ms = (v: number) => `${Math.round(v)}ms`;
  const parts = [`${ms(s.cpuMs)} CPU`];
  if (Math.round(s.stalledMs) > 0)
    parts.push(`${ms(s.stalledMs)} stalled off-CPU`);
  for (const [what, v] of Object.entries(s.awaitedMs).sort(
    (a, b) => b[1] - a[1],
  ))
    if (Math.round(v) > 0)
      parts.push(`${ms(v)} ${AWAITED_NAMES[what] ?? `awaiting ${what}`}`);
  const shared =
    Math.round(s.sharedMs) > 0
      ? ` (${ms(s.sharedMs)} of the CPU and stalls also credited to other ops)`
      : "";
  return parts.join(" + ") + shared;
}

/**
 * `1502ms own of 2500ms` when time was excluded, else the one duration. When
 * the run-time cap found time the thread provably did not run, it leads:
 * `≤1502ms own, ≥900ms unattributed wait, of 2500ms` — at a glance the op was
 * (partly) waiting on something nobody named, not working.
 */
export function timeLabel(d: SlowOpReportPayload): string {
  const wall = Math.round(d.durationMs);
  const unattributed = Math.round(d.waits?.[UNATTRIBUTED_LAYER] ?? 0);
  const split = d.ownSplit ? ` = ${ownSplitLabel(d.ownSplit)}` : "";
  if (d.ownMs !== undefined && unattributed > 0)
    return `≤${Math.round(d.ownMs)}ms own${split}, ≥${unattributed}ms unattributed wait, of ${wall}ms`;
  if (d.ownMs === undefined) return `${wall}ms`;
  if (Math.round(d.ownMs) === wall)
    return split ? `${wall}ms own${split}` : `${wall}ms`;
  if (d.latency === true)
    return `${Math.round(d.ownMs)}ms latency of ${wall}ms`;
  return `${Math.round(d.ownMs)}ms own${split} of ${wall}ms`;
}
