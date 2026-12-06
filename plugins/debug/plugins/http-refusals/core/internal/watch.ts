import type { RefusalLine } from "./line";
import { refusalKeyOf, refusalKindKey, type RefusalKey } from "./key";
import {
  baselineSpan,
  hourOf,
  judgeRefusal,
  LOOKBACK_MS,
  RecentWindow,
  WINDOW_MS,
  type RefusalFinding,
} from "./rule";

/** How many of a key's latest refusals a report shows. */
export const SAMPLE_LINES = 5;

/** What the watch keeps per key, durably (the server's `http_refusal_keys`). */
export interface WatchedKey extends RefusalKey {
  /** Its first refusal in this database (never reset). */
  firstSeen: number;
  lastSeen: number;
  episodeUntil: number | null;
}

/** One key's count for one UTC hour (the server's `http_refusal_hours`). */
export interface WatchedHour {
  key: string;
  hour: number;
  count: number;
}

/** A refusal as a report shows it. */
export interface RefusalSample {
  t: number;
  path: string;
  message: string | null;
  caller?: RefusalLine["caller"];
}

/** What one observed refusal came to. */
export interface Observation {
  key: RefusalKey;
  /** Null unless this refusal opens a reportable episode. */
  finding: RefusalFinding | null;
  /** The key's refusals in the last hour, this one included. */
  windowCount: number;
  /** The key's last refusal before this one, or null. */
  previousSeen: number | null;
  /** The key's latest refusals in this process, newest last (this one included). */
  samples: readonly RefusalSample[];
}

/**
 * What changed since the last {@link RefusalWatch.takeChanges}, to persist:
 * each touched key as it stands, and each touched hour's ADDED count (a
 * delta, so two writers' increments add up instead of overwriting).
 */
export interface WatchChanges {
  keys: WatchedKey[];
  hourDeltas: WatchedHour[];
}

// A key idle this long is new again and its hours are past the baseline: its
// in-memory state (window, samples, hours) is dropped. Its durable row stays.
const IDLE_PRUNE_MS = LOOKBACK_MS + 2 * WINDOW_MS;

/**
 * The unusual-refusals watch as a state machine over refusals: the serving
 * backend hydrates it from its database and persists its changes; the replay
 * script folds a log through it. Both judge with {@link judgeRefusal}, so the
 * replay's findings are the backend's.
 */
export class RefusalWatch {
  private readonly keys = new Map<string, WatchedKey>();
  /** key → hour → count, over the lookback (older hours pruned on read). */
  private readonly hours = new Map<string, Map<number, number>>();
  /** `<status> [<kind>]` → its last refusal on any route. */
  private readonly kindLastSeen = new Map<string, number>();
  private readonly windows = new Map<string, RecentWindow>();
  private readonly samples = new Map<string, RefusalSample[]>();
  private watchingSince: number | null;
  private readonly dirtyKeys = new Set<string>();
  private readonly hourDeltas = new Map<string, Map<number, number>>();
  private lastPrune = 0;

  /**
   * @param snapshot what the database holds; `since` is when its counting
   *   began (its oldest key's first refusal), null for none.
   */
  constructor(snapshot?: {
    since: number | null;
    keys: readonly WatchedKey[];
    hours: readonly WatchedHour[];
  }) {
    this.watchingSince = snapshot?.since ?? null;
    for (const k of snapshot?.keys ?? []) this.restoreKey(k);
    for (const h of snapshot?.hours ?? [])
      this.hoursOf(h.key).set(h.hour, h.count);
  }

  private restoreKey(k: WatchedKey): void {
    this.keys.set(k.key, { ...k });
    if (k.kind !== null)
      this.seeKind(refusalKindKey(k.status, k.kind), k.lastSeen);
  }

  private seeKind(kindKey: string, t: number): void {
    this.kindLastSeen.set(
      kindKey,
      Math.max(this.kindLastSeen.get(kindKey) ?? t, t),
    );
  }

  private hoursOf(key: string): Map<number, number> {
    let m = this.hours.get(key);
    if (!m) this.hours.set(key, (m = new Map()));
    return m;
  }

  /** When counting began, or null. */
  get since(): number | null {
    return this.watchingSince;
  }

  observe(line: RefusalLine, t: number): Observation {
    this.prune(t);
    const key = refusalKeyOf(line);
    const prior = this.keys.get(key.key) ?? null;
    const kindKey =
      key.kind === null ? null : refusalKindKey(key.status, key.kind);

    let window = this.windows.get(key.key);
    if (!window) this.windows.set(key.key, (window = new RecentWindow()));
    const windowCount = window.add(t);

    const hours = this.hoursOf(key.key);
    const span = baselineSpan(t);
    const baselineHours: number[] = [];
    for (const [hour, count] of hours) {
      if (hour < span.from - WINDOW_MS) hours.delete(hour);
      else if (hour >= span.from && hour < span.to) baselineHours.push(count);
    }

    const { finding, episodeUntil } = judgeRefusal({
      now: t,
      watchingSince: this.watchingSince,
      keyLastSeen: prior?.lastSeen ?? null,
      ...(kindKey === null
        ? {}
        : { kindLastSeen: this.kindLastSeen.get(kindKey) ?? null }),
      windowCount,
      baselineHours,
      episodeUntil: prior?.episodeUntil ?? null,
    });

    const hour = hourOf(t);
    hours.set(hour, (hours.get(hour) ?? 0) + 1);
    let deltas = this.hourDeltas.get(key.key);
    if (!deltas) this.hourDeltas.set(key.key, (deltas = new Map()));
    deltas.set(hour, (deltas.get(hour) ?? 0) + 1);

    // Lines can arrive slightly out of order (a slow body read): times only
    // move forward.
    this.keys.set(key.key, {
      ...key,
      firstSeen: Math.min(prior?.firstSeen ?? t, t),
      lastSeen: Math.max(prior?.lastSeen ?? t, t),
      episodeUntil,
    });
    this.dirtyKeys.add(key.key);
    if (this.watchingSince === null || t < this.watchingSince)
      this.watchingSince = t;
    if (kindKey !== null) this.seeKind(kindKey, t);

    let samples = this.samples.get(key.key);
    if (!samples) this.samples.set(key.key, (samples = []));
    samples.push({
      t,
      path: line.path,
      message: line.message,
      ...(line.caller === undefined ? {} : { caller: line.caller }),
    });
    if (samples.length > SAMPLE_LINES) samples.shift();

    return {
      key,
      finding,
      windowCount,
      previousSeen: prior?.lastSeen ?? null,
      samples: [...samples],
    };
  }

  /** Drop the in-memory state of keys idle past the lookback, once an hour. */
  private prune(now: number): void {
    if (now - this.lastPrune < WINDOW_MS) return;
    this.lastPrune = now;
    for (const [key, k] of this.keys) {
      if (now - k.lastSeen <= IDLE_PRUNE_MS || this.dirtyKeys.has(key))
        continue;
      this.keys.delete(key);
      this.hours.delete(key);
      this.windows.delete(key);
      this.samples.delete(key);
    }
    for (const [kindKey, last] of this.kindLastSeen)
      if (now - last > IDLE_PRUNE_MS) this.kindLastSeen.delete(kindKey);
  }

  /** Every key and hour changed since the last call; the watch forgets them. */
  takeChanges(): WatchChanges {
    const keys = [...this.dirtyKeys].map((k) => ({ ...this.keys.get(k)! }));
    const hourDeltas: WatchedHour[] = [];
    for (const [key, m] of this.hourDeltas)
      for (const [hour, count] of m) hourDeltas.push({ key, hour, count });
    this.dirtyKeys.clear();
    this.hourDeltas.clear();
    return { keys, hourDeltas };
  }

  /** Changes a write failed to persist: take them again with the next ones. */
  restoreChanges(changes: WatchChanges): void {
    for (const k of changes.keys)
      if (this.keys.has(k.key)) this.dirtyKeys.add(k.key);
    for (const h of changes.hourDeltas) {
      let m = this.hourDeltas.get(h.key);
      if (!m) this.hourDeltas.set(h.key, (m = new Map()));
      m.set(h.hour, (m.get(h.hour) ?? 0) + h.count);
    }
  }
}
