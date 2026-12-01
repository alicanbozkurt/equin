import { MAX_TIMER_MS } from "./max-timer";
import type { WallClockReason } from "./wall-now";

export interface WallInstantOptions {
  /** The wall clock, in epoch ms (injected for tests; default `Date.now`). */
  now?: () => number;
}

/**
 * Call `onReached` once the wall clock reaches `atMs` (epoch ms) — a calendar
 * boundary (the next local midnight, the turn of a month), a schedule's
 * run-at: an instant, never a delay. The timer is only a wake-up call: when
 * it fires, the wall clock says whether the instant has come, and it re-arms
 * for the rest. So an instant past `setTimeout`'s range (2^31 − 1 ms, ~24.8
 * days) waits in steps instead of firing at once: on 2026-12-01 the
 * month clock's timer to Jan 1 (31 days) fired every frame, and each fire
 * re-rendered its reader, which armed it again — /places re-rendered ~70/s
 * (report-1796147084-kewy88). A wall instant fires on wake when a sleep
 * passed it, which is what a calendar boundary means.
 *
 * `why` states why the wall clock is right here (as `wallNow`). Returns the
 * cancel; cancelling after it fired is a no-op.
 */
export function armWallInstant(
  atMs: number,
  onReached: () => void,
  _why: WallClockReason,
  opts: WallInstantOptions = {},
): () => void {
  const now = opts.now ?? Date.now;
  let timer: ReturnType<typeof setTimeout>;
  const check = (): void => {
    const ms = atMs - now();
    if (ms > 0) timer = setTimeout(check, Math.min(ms, MAX_TIMER_MS));
    else onReached();
  };
  timer = setTimeout(check, Math.min(Math.max(0, atMs - now()), MAX_TIMER_MS));
  return () => clearTimeout(timer);
}
