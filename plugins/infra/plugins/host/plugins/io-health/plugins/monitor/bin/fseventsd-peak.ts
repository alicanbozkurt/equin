// fseventsd's peak resident size per pid, carried from tick to tick in the
// monitor's state file and written on every tick: io-health's
// `fseventsd-stuck` rule reads it from the newest tick, so the finding holds
// for as long as a stuck fseventsd lives (until a restart gives it a new pid),
// however quiet the machine gets and however much of it the kernel compresses.
//
// Why: on 2026-11-30 fseventsd's event table filled at 16:06Z and it stayed
// stuck (4.6–4.9 GB) until a restart at 22:49Z, but `daemon-cpu` cleared in
// the quiet hours 20:47 → 22:13Z (0–3 % CPU), so the health report was green.
import type {
  FseventsdPeak,
  FseventsdStuckBar,
} from "@plugins/infra/plugins/host/plugins/io-health/core";

/** io-health's stuck bar, spelled here (no runtime import) and held to it by the type. */
export const STUCK_RSS_MB: FseventsdStuckBar = 256;

/**
 * The peak after this tick's reading of fseventsd (`undefined` while it is
 * not running: the next pid starts over). Same pid: the higher of the carried
 * peak and this reading, and the first tick at or over the stuck bar kept.
 */
export function nextFseventsdPeak(
  prev: FseventsdPeak | undefined,
  proc: { pid: number; rss_mb: number } | undefined,
  t: number,
): FseventsdPeak | undefined {
  if (proc === undefined) return undefined;
  const over = proc.rss_mb >= STUCK_RSS_MB ? t : null;
  if (prev === undefined || prev.pid !== proc.pid)
    return { pid: proc.pid, rss_mb: proc.rss_mb, at: t, over_at: over };
  const higher = proc.rss_mb > prev.rss_mb;
  return {
    pid: prev.pid,
    rss_mb: higher ? proc.rss_mb : prev.rss_mb,
    at: higher ? t : prev.at,
    over_at: prev.over_at ?? over,
  };
}
