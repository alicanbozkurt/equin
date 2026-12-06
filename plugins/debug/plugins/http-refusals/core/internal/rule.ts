// The unusual-refusals rule, as pure arithmetic: the serving backend's watch
// (plugins/unusual) and the replay over a log (scripts/replay.ts) both judge
// with it, so what a replay says would have fired is what fires.
//
// See the plugin's CLAUDE.md § "Unusual refusals" for the rule in words.

const HOUR_MS = 60 * 60 * 1000;

/** How far back "normal" reaches. */
export const LOOKBACK_MS = 7 * 24 * HOUR_MS;
/** How long a database must have been counting before anything is reported. */
export const WARMUP_MS = 24 * HOUR_MS;
/** The window an unusual rate is counted over. */
export const WINDOW_MS = HOUR_MS;
/** Fewer refusals than this in the window are never unusual. */
export const UNUSUAL_FLOOR = 20;
/** How many times its normal busy hour the window must reach. */
export const UNUSUAL_RATIO = 4;
/**
 * The share of a key's baseline hours allowed to be busier than its "normal
 * busy hour" (the baseline's 95th percentile): a storm of up to 5% of the
 * hours counted (8 of a week's 168) does not raise the bar for its recurrence.
 */
export const BUSY_HOUR_QUANTILE = 0.05;
/** An episode ends once its key has been neither new nor unusual this long. */
export const EPISODE_QUIET_MS = HOUR_MS;

/** The UTC hour an instant falls in. */
export function hourOf(t: number): number {
  return t - (t % HOUR_MS);
}

/**
 * The hours a key's normal rate is read from at `now`: the `LOOKBACK_MS`
 * before the hour the window starts in, so a burst that began under an hour
 * ago is never part of its own baseline.
 */
export function baselineSpan(now: number): { from: number; to: number } {
  const to = hourOf(now - WINDOW_MS);
  return { from: to - LOOKBACK_MS, to };
}

/**
 * How many hours of {@link baselineSpan} this database was counting for —
 * the hours a key's quiet hours are zeros of. 0 before counting began.
 */
export function coveredHours(
  now: number,
  watchingSince: number | null,
): number {
  if (watchingSince === null) return 0;
  const { from, to } = baselineSpan(now);
  const start = Math.max(from, hourOf(watchingSince));
  return Math.max(0, Math.round((to - start) / HOUR_MS));
}

/**
 * A key's normal busy hour: the 95th percentile of its hourly counts over the
 * baseline's covered hours (hours with none count as 0). The busiest
 * `floor(5% × covered)` hours are above it, so a past storm that short does
 * not hide its own recurrence for a week.
 */
export function normalBusyHour(
  hourlyCounts: readonly number[],
  covered: number,
): number {
  const sorted = [...hourlyCounts].sort((a, b) => b - a);
  const rank = Math.floor(
    BUSY_HOUR_QUANTILE * Math.max(covered, sorted.length),
  );
  return sorted[rank] ?? 0;
}

/** How many refusals in the window make a key unusual. */
export function unusualThreshold(busyHour: number): number {
  return Math.max(UNUSUAL_FLOOR, UNUSUAL_RATIO * busyHour);
}

export interface JudgeInput {
  now: number;
  /** When this database's counting began, or null for none yet. */
  watchingSince: number | null;
  /** The key's last refusal before this one, or null. */
  keyLastSeen: number | null;
  /**
   * For a refusal whose body names its kind: the last refusal of that status
   * and kind on ANY route before this one, or null. Undefined for a kindless
   * refusal.
   */
  kindLastSeen?: number | null;
  /** The key's refusals in the last `WINDOW_MS`, this one included. */
  windowCount: number;
  /** The key's counts per hour over {@link baselineSpan} (hours with none may be left out). */
  baselineHours: readonly number[];
  /** Until when the key's current episode lasts, or null. */
  episodeUntil: number | null;
}

export type RefusalFinding =
  | { trigger: "new" }
  | { trigger: "unusual"; threshold: number; normalBusyHour: number };

export interface JudgeResult {
  /** What to report now, or null (nothing unusual, warming up, or the episode already reported). */
  finding: RefusalFinding | null;
  episodeUntil: number | null;
}

function unseenSince(lastSeen: number | null, now: number): boolean {
  return lastSeen === null || now - lastSeen > LOOKBACK_MS;
}

/**
 * Judge one refusal of a key.
 *
 * - **New**: the key had no refusal in the last 7 days — and, when the body
 *   names its kind, neither had that status and kind on any other route: a
 *   named refusal the backend already gives elsewhere is a known deliberate
 *   one reaching a new route (main's agent-write 403 on each write route an
 *   agent's page touches), not a new way of refusing.
 * - **Unusual**: the key's refusals in the last hour reach
 *   max(20, 4 × its normal busy hour of the last 7 days).
 * - **One report per episode**: either opens an episode that lasts until the
 *   key has been neither for an hour; nothing more is reported inside it.
 * - **Warm-up**: nothing is reported until the database has counted for 24 h;
 *   episodes still open and close, so a storm under way at the end of the
 *   warm-up is not reported as it crosses it.
 */
export function judgeRefusal(input: JudgeInput): JudgeResult {
  const { now } = input;
  const isNew =
    unseenSince(input.keyLastSeen, now) &&
    (input.kindLastSeen === undefined || unseenSince(input.kindLastSeen, now));
  const busyHour = normalBusyHour(
    input.baselineHours,
    coveredHours(now, input.watchingSince),
  );
  const threshold = unusualThreshold(busyHour);
  const isUnusual = input.windowCount >= threshold;
  if (!isNew && !isUnusual)
    return { finding: null, episodeUntil: input.episodeUntil };
  const open = input.episodeUntil !== null && input.episodeUntil > now;
  const warm =
    input.watchingSince !== null && now - input.watchingSince >= WARMUP_MS;
  const episodeUntil = Math.max(
    now + EPISODE_QUIET_MS,
    input.episodeUntil ?? 0,
  );
  if (open || !warm) return { finding: null, episodeUntil };
  return {
    finding: isNew
      ? { trigger: "new" }
      : { trigger: "unusual", threshold, normalBusyHour: busyHour },
    episodeUntil,
  };
}

/**
 * A key's refusals over the last `WINDOW_MS`, kept per minute. In memory: a
 * restart starts the window empty, so a storm under way is counted again from
 * the restart (its hours are in the baseline table regardless).
 */
export class RecentWindow {
  private readonly minutes = new Map<number, number>();

  add(t: number, n = 1): number {
    const minute = t - (t % 60_000);
    this.minutes.set(minute, (this.minutes.get(minute) ?? 0) + n);
    return this.count(t);
  }

  count(now: number): number {
    let total = 0;
    for (const [minute, n] of this.minutes) {
      if (minute <= now - WINDOW_MS) this.minutes.delete(minute);
      else total += n;
    }
    return total;
  }
}
