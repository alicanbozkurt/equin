/** One sliding window: at most `max` submissions per `ms`. */
export interface RateWindow {
  ms: number;
  max: number;
}

export type RateDecision = { ok: true } | { ok: false; retryAfterS: number };

/** The longest window: how far back a limiter must read a visitor's history. */
export function rateLookbackMs(windows: readonly RateWindow[]): number {
  if (windows.length === 0) {
    throw new Error("visitor-guard: a rate limit needs at least one window");
  }
  return Math.max(...windows.map((w) => w.ms));
}

/**
 * May one more submission arrive at `now`, given when this visitor's earlier
 * ones did? Each site passes its own windows (they are data, never a default).
 * Over a window, the wait is until enough of its oldest submissions age out
 * of it — the longest wait across the windows that are full.
 */
export function rateDecision(
  prior: readonly Date[],
  now: Date,
  windows: readonly RateWindow[],
): RateDecision {
  let waitMs = 0;
  for (const w of windows) {
    const inWindow = prior
      .map((d) => d.getTime())
      .filter((t) => t > now.getTime() - w.ms)
      .sort((a, b) => a - b);
    if (inWindow.length < w.max) continue;
    // The (n - max + 1)-th oldest must leave the window for one slot to open.
    const freeing = inWindow[inWindow.length - w.max]!;
    waitMs = Math.max(waitMs, freeing + w.ms - now.getTime());
  }
  return waitMs === 0
    ? { ok: true }
    : { ok: false, retryAfterS: Math.max(1, Math.ceil(waitMs / 1000)) };
}

/**
 * How long a rate-limited visitor waits, in words a form can say inline:
 * "a minute", "5 minutes", "2 hours" — rounded up, so the wait it names is
 * never shorter than the one the server answered.
 */
export function retryWaitText(retryAfterS: number): string {
  const minutes = Math.ceil(retryAfterS / 60);
  if (minutes <= 1) return "a minute";
  if (minutes < 60) return `${minutes} minutes`;
  const hours = Math.ceil(minutes / 60);
  return hours === 1 ? "an hour" : `${hours} hours`;
}
