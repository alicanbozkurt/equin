import { createKeyedCoalescer } from "@plugins/packages/plugins/coalesce/core";
import { createInflight } from "@plugins/packages/plugins/inflight/core";
import { createRefcountHub } from "@plugins/packages/plugins/refcount-hub/core";
import { wallNow } from "@plugins/packages/plugins/deadline/core";
import {
  beginWait,
  markWait,
} from "@plugins/infra/plugins/runtime-profiler/core";

/**
 * What a change source says moved, handed to `trigger`:
 *
 * - nothing (`trigger()`): anything `facts` or `compute` reads may have moved.
 * - `{ resync: true }`: the source lost events, so anything may have moved
 *   unheard.
 * - `{ moved: n }`: ONLY the inputs `n` names moved — the source heard nothing
 *   else. A pass whose every trigger is narrowed asks `stillHolds` first, and
 *   ends there when the held value still stands.
 */
export type WatchedTrigger<N> = { resync: true } | { moved: N };

export interface WatchedMemoOptions<T, F, N = never> {
  /** Names the profiler markers (`memo-watched-hit:<name>`, …). */
  name: string;
  /**
   * Read what `compute` needs and `signatureOf` fingerprints — the expensive
   * scan both share, so one read serves both (a git status, a dir listing).
   */
  facts: (key: string) => Promise<F>;
  /**
   * The fingerprint of every input `compute` reads, given the facts just
   * read. Only the unwatched path calls it: a watched value is kept fresh by
   * its change source, never by a probe.
   */
  signatureOf: (key: string, facts: F) => Promise<string>;
  /** The value, computed over `facts` — it never re-reads them. */
  compute: (key: string, facts: F) => Promise<T>;
  /**
   * Open `key`'s change source: call `trigger` after every change that can
   * move the value (`trigger(true)` when the source lost events and anything
   * may have moved). Resolves once the source is live — every change made
   * after that is heard — with its stop; rejects when `key` cannot be
   * watched.
   */
  changes: (
    key: string,
    trigger: (how?: WatchedTrigger<N>) => void,
  ) => Promise<() => void>;
  /**
   * Whether the held value still stands when only the inputs `moved` names
   * changed since it was computed over `held` (its facts). Read only what
   * those inputs feed — the cheap part of `facts` — and answer from it: true
   * ends the pass with no `facts` and no `compute`; false runs the full pass.
   * Absent, every pass computes. Called with the held value's OWN facts, so
   * an answer is about the value readers hold, never about a later read.
   */
  stillHolds?: (key: string, held: F, moved: readonly N[]) => Promise<boolean>;
  /** Whether a pass's value is the one held (default: JSON equality). */
  equals?: (a: T, b: T) => boolean;
  /** The `bg` span each pass runs under (default `watched-memo:<name>:pass`). */
  passLabel?: string;
  /**
   * Keep a key watched for `ms` after it is likely to be read again: when its
   * last watcher leaves (a reader coming back), and on `warm(key)` (a reader
   * likely to come). Each such key holds a LEASE — a watcher like any other,
   * with no listener — so a reader arriving within `ms` gets the held value
   * instead of waiting on a first pass. A lease is held only while no
   * reader watches the key. At most `max` leases at once — the oldest
   * `warm` one dropped first, then the oldest — so what they cost (a watch)
   * is bounded. Absent: the last watcher leaving closes the key.
   *
   * A key only a lease holds runs NO pass on a change: it is marked stale
   * (the changes kept, folded), and the deferred pass runs when a reader
   * arrives (`get` waits for it, `watch` starts it) or `warm(key)` renews
   * the lease. Its pass 1 still runs when the lease opens the watch. So a
   * checkout nobody looks at costs a pass per turn end, not per change — and
   * a reader of a key unchanged since reads the held value at once.
   */
  linger?: { ms: number; max: number };
}

/**
 * One lease as it can outlive the process: the key, why it is held (`left`: a
 * reader left it; `warm`: `warm(key)`), and when it ends (epoch ms, wall
 * clock — the next process judges it).
 */
export interface LeaseRecord {
  key: string;
  kind: "left" | "warm";
  until: number;
}

export interface WatchedMemo<T> {
  /**
   * The value for `key`. Watched: the value the last pass computed — no
   * probe, no compute. Opening: the first pass's value. Unwatched, or after
   * a failed pass: a signature probe, then the cached value on a hit or a
   * single-flight compute on a miss, its failure thrown here.
   */
  get(key: string): Promise<T>;
  /**
   * Keep `key` watched until the returned stop runs, and hear `onChange`
   * after every pass that moved the value (or failed). Resolves once the
   * change source is live; rejects with its error when it cannot be opened.
   * Watchers of one key share one source and one pass per change.
   */
  watch(key: string, onChange: () => void): Promise<() => void>;
  /**
   * A reader is likely to come for `key`: keep it watched for `linger.ms`
   * (a lease — see `linger`), its first pass started now rather than when
   * the reader arrives. A key already leased has its lease renewed; one a
   * reader watches now needs none (its leaving leases it) — both resolve at
   * once. Otherwise resolves once the watch it opens is live, and rejects
   * with its error when it cannot be opened (the lease is then gone). Throws
   * when the memo has no `linger`.
   */
  warm(key: string): Promise<void>;
  /**
   * Hear the leases held after every change to them (begun, renewed, ended),
   * at most once per operation — for a caller keeping them across a restart
   * (`restoreLeases` in the next process). Returns the unsubscribe.
   */
  onLeasesChange(
    listener: (records: readonly LeaseRecord[]) => void,
  ): () => void;
  /**
   * Take back leases an earlier process held (`onLeasesChange`): each record
   * not yet expired, on a key no reader watches and no lease holds, is leased
   * again until its end (never past `linger.ms` from now) — its first pass
   * started now, so a reader coming back reads a held value. At most the room
   * `linger.max` leaves, `left` records first (a reader was just on them),
   * then the latest-ending. Resolves once every watch it opened is live, with
   * the keys whose watch could not be opened (their lease is gone) — never
   * rejects for one. Throws when the memo has no `linger`. Only the key
   * crosses: its value is computed by the new watch.
   */
  restoreLeases(records: readonly LeaseRecord[]): Promise<{
    restored: number;
    failed: { key: string; error: unknown }[];
  }>;
  /** Drop the unwatched path's cached entry for `key`. */
  evict(key: string): void;
}

/**
 * How pass 1 ended: its value, or none — the get falls to the probe path —
 * and why: the pass failed, or the entry closed (its last watcher left) first.
 */
type FirstOutcome<T> =
  { ok: true; value: T } | { ok: false; why: "failed" | "closed" };

type EntryState<T, F> =
  | {
      kind: "opening";
      first: Promise<FirstOutcome<T>>;
      settle: (outcome: FirstOutcome<T>) => void;
    }
  | {
      kind: "watched";
      value: T;
      /** The facts of the pass that last ran in full — what `value` is over. */
      facts: F;
    }
  | {
      /**
       * The last pass failed. Kept for inspection only: a get takes the probe
       * path, which raises the error the CURRENT state gives.
       */
      kind: "demoted";
      error: unknown;
    };

/** One watched key: its state, its watchers, and the notify to them. */
interface Entry<T, F, N> {
  key: string;
  state: EntryState<T, F>;
  /** Live `watch` holds. The last one leaving closes the entry at once. */
  holders: number;
  closed: boolean;
  /** Set once the change source is live: a trigger before then is moot. */
  live: boolean;
  /**
   * Set once pass 1 has started: from then on IT answers the readers waiting
   * on it — a close does not strand them (see `close`).
   */
  firstStarted: boolean;
  /**
   * The changes heard while only a lease held the key, their pass not run
   * yet (`linger`): the held value may be behind them. Null: nothing deferred.
   */
  deferred: PassCause<N>[] | null;
  /** The pass a reader or a renewal started for `deferred`, until it settles. */
  catchUp: Promise<void> | null;
  emit: () => void;
}

/** Why a pass runs: one per trigger folded into it. */
type PassCause<N> = { kind: "any" } | { kind: "narrow"; moved: N };

const jsonEquals = (a: unknown, b: unknown): boolean =>
  JSON.stringify(a) === JSON.stringify(b);

/**
 * A memo whose freshness authority is its WATCH, not a probe on every read.
 *
 * While a key is watched, its change source drives passes — `facts`, then
 * `compute` over them — one at a time, the triggers landing mid-pass folded
 * into one trailing pass (`packages/coalesce`); a `get` returns the held value
 * with no git spawn. Every pass computes: nothing is skipped on an equal
 * signature, since a change read mid-pass and then undone would bring the
 * signature back while the value still showed it. Pass 1 starts after the
 * source is live, a change during or after a pass triggers another, and the
 * value is set before watchers hear of it — so a reader sees the newest
 * value, stale by at most the one pass in flight. That suffices because the
 * value is pushed: no ETag is minted from the held value. (Re-adding a
 * revalidate means returning the entry's own signature, never a fresh probe.)
 *
 * The one exception is keyed on WHAT changed, not on a signature: when every
 * trigger folded into a pass is narrowed (`{ moved }` — the source heard only
 * those inputs move), `stillHolds` is asked against the held value's own
 * facts, and a yes ends the pass (`memo-still-holds:<name>`). That is sound
 * where a signature skip is not: nothing else moved, so nothing read
 * mid-pass can have been undone, and the answer is about the facts the held
 * value was computed over. Any other trigger in the batch runs the full pass.
 *
 * A failed pass demotes the key — watchers are told, and `get` takes the
 * probe path, which raises the real error — until a pass succeeds again.
 *
 * Unwatched (or demoted) keys take the probe path: `facts` → `signatureOf` →
 * the cached value on a hit, else a compute single-flighted per
 * `key\0signature` over the PROBE's facts (one scan per miss, not two),
 * cached only when a re-probe after it still reads the same signature.
 *
 * There is no `prime`: a watcher cannot bypass the single-flight or order a
 * write by hand, and a closed key drops its value. Keeping a key warm is
 * keeping it WATCHED (`linger`: a lease is one more watcher, with no
 * listener), so a warm value is always one its change source tracks — never
 * a value held past its source. A key only a lease holds defers its passes
 * until a reader or a renewal (see `linger`): its source marks it stale, and
 * the reader is handed nothing older than that stale mark's pass.
 */
export function createWatchedMemo<T, F, N = never>(
  opts: WatchedMemoOptions<T, F, N>,
): WatchedMemo<T> {
  const { name } = opts;
  const equals = opts.equals ?? jsonEquals;
  const passLabel = opts.passLabel ?? `watched-memo:${name}:pass`;
  const entries = new Map<string, Entry<T, F, N>>();
  const cache = new Map<string, { signature: string; value: T }>();
  const inflight = createInflight(`watched-memo:${name}`);

  // A pass is the WATCH's work, never its triggering caller's: each runs as
  // its own root entry, outside every caller's async context. Nested in the
  // caller (a plain `runTracked`), a pass inherited whatever that caller held
  // — a warm-up's heavy-read slot (`withHeavyReadSlot` is reentrant by async
  // context), a live read's gate lease — and kept it after the caller let
  // go: on main 2026-12-02 the edited-files lease restore (a warm-up)
  // started 7 passes whose diffs all took the reentrant fast path, so 8
  // `git diff`s ran at once with no slot, 2.0–3.5 s each, and the person's
  // own ~60 ms diff took 2.5 s among them (report-1796059415-fonzx5).
  const passes = createKeyedCoalescer<Entry<T, F, N>, PassCause<N>>({
    name: `memo-pass:${name}`,
    run: (entry, causes) => pass(entry, causes),
    rootEntry: passLabel,
  });

  function settleFirst(entry: Entry<T, F, N>, outcome: FirstOutcome<T>): void {
    if (entry.state.kind === "opening") entry.state.settle(outcome);
  }

  /**
   * The narrowed inputs, when every trigger folded into this pass named
   * what moved and the entry holds a value to judge — else null (full pass).
   */
  function narrowedOnly(
    entry: Entry<T, F, N>,
    causes: readonly PassCause<N>[],
  ): N[] | null {
    if (opts.stillHolds === undefined) return null;
    if (entry.state.kind !== "watched" || causes.length === 0) return null;
    const moved: N[] = [];
    for (const cause of causes) {
      if (cause.kind !== "narrow") return null;
      moved.push(cause.moved);
    }
    return moved;
  }

  async function pass(
    entry: Entry<T, F, N>,
    causes: readonly PassCause<N>[],
  ): Promise<void> {
    if (entry.closed) {
      settleFirst(entry, { ok: false, why: "closed" });
      return;
    }
    if (entry.state.kind === "opening") entry.firstStarted = true;
    let value: T;
    let facts: F;
    try {
      const moved = narrowedOnly(entry, causes);
      if (moved !== null && entry.state.kind === "watched") {
        // Passes run one at a time and only a pass writes the state, so the
        // held facts are still the held value's while this runs.
        if (await opts.stillHolds!(entry.key, entry.state.facts, moved)) {
          markWait(`memo-still-holds:${name}`);
          return;
        }
      }
      facts = await opts.facts(entry.key);
      value = await opts.compute(entry.key, facts);
    } catch (error) {
      // Not rethrown: the coalescer would raise it unhandled. The probe path
      // re-raises the real error to every reader that asks.
      if (entry.closed) {
        settleFirst(entry, { ok: false, why: "failed" });
        return;
      }
      if (entry.state.kind === "opening") {
        // Readers awaiting pass 1 fall through to the probe path themselves.
        entry.state.settle({ ok: false, why: "failed" });
        entry.state = { kind: "demoted", error };
        return;
      }
      entry.state = { kind: "demoted", error };
      entry.emit();
      return;
    }
    if (entry.closed) {
      // Closed while this ran: it writes nothing and tells nobody, but the
      // readers that waited on pass 1 take its value — stale by at most this
      // pass, like any pass-1 value (a live reader's re-subscribe opens a new
      // watch, whose own pass 1 and notify supersede it) — instead of a probe
      // repeating the same reads.
      settleFirst(entry, { ok: true, value });
      return;
    }
    const state = entry.state;
    if (state.kind === "opening") {
      entry.state = { kind: "watched", value, facts };
      state.settle({ ok: true, value });
      return;
    }
    // Equal: keep the held object, so a reader comparing by identity sees no
    // change, and tell nobody — but take this pass's facts: the held value is
    // over them now (a merge-base can move and leave the list the same).
    if (state.kind === "watched" && equals(state.value, value)) {
      entry.state = { kind: "watched", value: state.value, facts };
      return;
    }
    entry.state = { kind: "watched", value, facts };
    entry.emit();
  }

  function close(entry: Entry<T, F, N>): void {
    if (entry.closed) return;
    entry.closed = true;
    if (entries.get(entry.key) === entry) {
      entries.delete(entry.key);
      // Lifecycle cleanup with the last watcher, as an unwatched get would
      // otherwise keep the key's probe entry for good.
      cache.delete(entry.key);
    }
    // Readers waiting on pass 1 are answered by it once it has started (the
    // pass settles them, value or failure): a close does not throw away work
    // already half done for them to redo it all on the probe path. That was
    // the cost of a tab reloading onto a new build at main's restart — its
    // re-subscribed watches dropped then reopened while pass 1 ran, and every
    // waiting read paid `facts` twice more (two whole-checkout `git status`)
    // plus the compute: 0.7–2.5 s per read, 2026-11-19. Before pass 1 starts
    // there is nothing to wait for: they take the probe path at once.
    if (!entry.firstStarted) settleFirst(entry, { ok: false, why: "closed" });
  }

  const hub = createRefcountHub<void>(async (key, emit) => {
    let settle!: (outcome: FirstOutcome<T>) => void;
    const first = new Promise<FirstOutcome<T>>((resolve) => {
      settle = resolve;
    });
    const entry: Entry<T, F, N> = {
      key,
      state: { kind: "opening", first, settle },
      holders: 0,
      closed: false,
      live: false,
      firstStarted: false,
      deferred: null,
      catchUp: null,
      emit: () => emit(),
    };
    entries.set(key, entry);
    let stop: () => void;
    try {
      stop = await opts.changes(key, (how) => {
        if (how !== undefined && "resync" in how) {
          markWait(`memo-resync:${name}`);
        }
        if (!entry.live || entry.closed) return;
        const cause: PassCause<N> =
          how !== undefined && "moved" in how
            ? { kind: "narrow", moved: how.moved }
            : { kind: "any" };
        if (leaseOnly(entry)) {
          defer(entry, cause);
          return;
        }
        passes.trigger(entry, [cause]);
      });
    } catch (err) {
      close(entry);
      throw err;
    }
    entry.live = true;
    // Pass 1 starts after the source is live, so it reads every change the
    // source did not report.
    if (!entry.closed) passes.trigger(entry, [{ kind: "any" }]);
    return () => {
      close(entry);
      stop();
    };
  });

  /**
   * Whether only a lease holds `entry` — no reader watches it. A change then
   * defers its pass (see `linger`). `leases` is declared below; this runs
   * only on a change, after construction.
   */
  function leaseOnly(entry: Entry<T, F, N>): boolean {
    return entry.holders === 1 && leases.get(entry.key)?.entry === entry;
  }

  /** Keep `cause` for the pass a reader or a renewal runs later. */
  function defer(entry: Entry<T, F, N>, cause: PassCause<N>): void {
    if (entry.deferred === null) {
      markWait(`memo-pass-deferred:${name}`);
      entry.deferred = [cause];
      return;
    }
    // An `any` covers every other cause: keep one, so a long-unread key holds
    // one cause rather than one per change.
    if (entry.deferred[0]?.kind === "any") return;
    entry.deferred =
      cause.kind === "any" ? [cause] : [...entry.deferred, cause];
  }

  /**
   * Run the pass `entry`'s deferred changes are owed, if any, and hand back
   * the pass to wait for (one already started included) — null when the held
   * value is behind no change.
   */
  function catchUp(entry: Entry<T, F, N>): Promise<void> | null {
    const causes = entry.deferred;
    if (causes !== null) {
      entry.deferred = null;
      const run: Promise<void> = passes.run(entry, causes).finally(() => {
        if (entry.catchUp === run) entry.catchUp = null;
      });
      entry.catchUp = run;
    }
    return entry.catchUp;
  }

  async function probe(key: string): Promise<T> {
    const facts = await opts.facts(key);
    const signature = await opts.signatureOf(key, facts);
    const hit = cache.get(key);
    if (hit?.signature === signature) {
      markWait(`memo-hit:${name}`);
      return hit.value;
    }
    // Join only a compute probed at THIS signature: one probed at an earlier
    // one may hand back a value older than the state this caller read.
    return inflight.run(
      `${key}\0${signature}`,
      async () => {
        markWait(`memo-miss:${name}`);
        const value = await opts.compute(key, facts);
        // Cache only when a re-probe still reads `signature`: the compute may
        // have read a later state that has since been undone, and caching it
        // under `signature` would serve the undone state for good.
        const again = await opts.signatureOf(key, await opts.facts(key));
        if (again === signature) {
          // Already cached under `signature` (a compute that landed first):
          // the same answer — hand back THAT object, so every reader of one
          // signature holds one object.
          const held = cache.get(key);
          if (held?.signature === signature) return held.value;
          cache.set(key, { signature, value });
        }
        return value;
      },
      { onJoin: () => beginWait(`memo-coalesce:${name}`, "join") },
    );
  }

  /** One watcher's hold on `key`'s entry, its listener swappable (a lease has none). */
  interface Hold {
    entry: Entry<T, F, N>;
    ready: Promise<void>;
    /** Stop hearing changes; the hold stays (a hold handed to a lease). */
    mute: () => void;
    /** Give the hold back; the last one closes the entry. Idempotent. */
    release: () => void;
  }

  function hold(
    key: string,
    onChange: () => void,
  ): Hold | { failed: Promise<void> } {
    let listener = onChange;
    const h = hub.acquire(key, () => listener());
    // `acquire` opened (or joined) the entry synchronously — unless it
    // joined an open that has already failed (its entry is closed, the
    // hub's own forgetting a microtask behind): that hold's `ready` rejects.
    const entry = entries.get(key);
    if (entry === undefined) {
      return {
        failed: h.ready.then(() => {
          throw new Error(`[watched-memo] ${name}: ${key} has no open entry`);
        }),
      };
    }
    entry.holders += 1;
    let released = false;
    return {
      entry,
      ready: h.ready,
      mute: () => {
        listener = () => {};
      },
      release: () => {
        if (released) return;
        released = true;
        entry.holders -= 1;
        // Close at once — before the source's stop, which the hub defers
        // until an open in flight lands — so readers awaiting a pass 1 that
        // has not started are answered now (one that has answers them).
        if (entry.holders === 0) close(entry);
        h.release();
      },
    };
  }

  // Leases (`linger`): holds with no listener, each on a key nobody watches,
  // ended after `linger.ms`, when a reader joins the key (its own hold keeps
  // it), or when a newer lease needs its room. In lease order, oldest first.
  // `left`: the last reader left (one coming back); `warm`: `warm(key)` (one
  // likely to come) — evicted first, so a burst of warms never pushes out the
  // keys a reader was just on.
  type LeaseKind = "left" | "warm";
  const leases = new Map<
    string,
    {
      entry: Entry<T, F, N>;
      kind: LeaseKind;
      /** When the lease ends (epoch ms, wall clock) — what `onLeasesChange` hands on. */
      until: number;
      release: () => void;
      timer: ReturnType<typeof setTimeout>;
    }
  >();

  const leaseListeners = new Set<(records: readonly LeaseRecord[]) => void>();
  let changeQueued = false;
  /**
   * Tell the lease listeners the leases held, once the operation is done (a
   * lease can end, evict and begin in one call): one notice per operation.
   */
  function leasesChanged(): void {
    if (leaseListeners.size === 0 || changeQueued) return;
    changeQueued = true;
    queueMicrotask(() => {
      changeQueued = false;
      const records: LeaseRecord[] = [...leases].map(([key, held]) => ({
        key,
        kind: held.kind,
        until: held.until,
      }));
      for (const listener of leaseListeners) listener(records);
    });
  }

  function endLease(key: string): void {
    const held = leases.get(key);
    if (held === undefined) return;
    leases.delete(key);
    clearTimeout(held.timer);
    held.release();
    leasesChanged();
  }

  /**
   * Renew `key`'s lease (its timer restarted, made the newest) when it still
   * holds the key's live entry; a lease left on an entry that closed under it
   * (its open failed) is ended instead.
   */
  function renew(linger: { ms: number }, key: string): boolean {
    const held = leases.get(key);
    if (held === undefined) return false;
    if (held.entry.closed || entries.get(key) !== held.entry) {
      endLease(key);
      return false;
    }
    leases.delete(key);
    clearTimeout(held.timer);
    leases.set(key, {
      ...held,
      until: wallNow("expiry") + linger.ms,
      timer: leaseTimer(linger.ms, key),
    });
    leasesChanged();
    return true;
  }

  function leaseTimer(ms: number, key: string): ReturnType<typeof setTimeout> {
    const timer = setTimeout(() => {
      if (leases.get(key)?.timer === timer) endLease(key);
    }, ms);
    // A lease never keeps a process alive.
    (timer as { unref?: () => void }).unref?.();
    return timer;
  }

  /** The lease to end for room: the oldest `warm` one, else the oldest. */
  function evictionVictim(): string | undefined {
    let oldest: string | undefined;
    for (const [key, held] of leases) {
      if (held.kind === "warm") return key;
      oldest ??= key;
    }
    return oldest;
  }

  /** Lease `h` (a hold already taken on `key`) for `ms` (default `linger.ms`). */
  function lease(
    linger: { ms: number; max: number },
    key: string,
    h: Hold,
    kind: LeaseKind,
    ms: number = linger.ms,
  ): void {
    endLease(key);
    while (leases.size >= linger.max) {
      const victim = evictionVictim();
      if (victim === undefined) break;
      markWait(`memo-lease-evicted:${name}`);
      endLease(victim);
    }
    leases.set(key, {
      entry: h.entry,
      kind,
      until: wallNow("expiry") + ms,
      release: h.release,
      timer: leaseTimer(ms, key),
    });
    leasesChanged();
  }

  /**
   * The saved records to lease again: unexpired, on keys free now, `left`
   * before `warm`, then the latest-ending — at most `room`.
   */
  function restorable(
    records: readonly LeaseRecord[],
    now: number,
    room: number,
  ): LeaseRecord[] {
    const byKey = new Map<string, LeaseRecord>();
    for (const r of records) {
      if (r.until <= now || leases.has(r.key)) continue;
      const entry = entries.get(r.key);
      if (entry !== undefined && entry.holders > 0 && !entry.closed) continue;
      const seen = byKey.get(r.key);
      if (seen === undefined || seen.until < r.until) byKey.set(r.key, r);
    }
    return [...byKey.values()]
      .sort(
        (a, b) =>
          (a.kind === b.kind ? 0 : a.kind === "left" ? -1 : 1) ||
          b.until - a.until,
      )
      .slice(0, Math.max(0, room));
  }

  return {
    async get(key) {
      const stale = entries.get(key);
      const owed = stale === undefined ? null : catchUp(stale);
      if (owed !== null) {
        // The held value is behind changes heard while only a lease held the
        // key: this reader waits for their pass — the watch's work, charged as
        // a join. Changes heard after it started are not waited for: a reader
        // is stale by at most the pass in flight, as on a watched key.
        const end = beginWait(`memo-catch-up:${name}`, "join");
        await owed.finally(end);
      }
      // Looked up again after the wait: the lease may have ended under it
      // (expired, evicted), and a closed entry's pass writes nothing — its
      // held value is the one from before every deferred change.
      const entry = entries.get(key);
      if (entry?.state.kind === "watched") {
        markWait(`memo-watched-hit:${name}`);
        return entry.state.value;
      }
      if (entry?.state.kind === "opening") {
        // Pass 1 is the watch's work, not this reader's: the wait is charged
        // as one. It holds no read-admission slot (a use-scoped slot is held
        // only around DB / fs / spawn uses — `packages/semaphore`); holding it,
        // every reader of a just-opened key sat on a slot for the whole first
        // git pass (2026-11-06: `wait read-admit` 2–17 s behind edited-files).
        const end = beginWait(`memo-opening:${name}`, "join");
        const outcome = await entry.state.first.finally(end);
        if (outcome.ok) return outcome.value;
        // Waited for pass 1 and got nothing: the reader pays the probe on top
        // (a full `facts` read or two). Named, so a profile says how often
        // and whether the pass failed or the watch closed under it.
        markWait(`memo-opening-${outcome.why}:${name}`);
      }
      return probe(key);
    },
    async watch(key, onChange) {
      const h = hold(key, onChange);
      // Joined an open that already failed: raise its error.
      if ("failed" in h) return h.failed.then(() => () => {});
      // A reader holds the key now: its lease, if any, is no longer needed
      // (and no longer takes a lease's room). Ended after the reader's hold
      // is taken, so the entry stays open.
      endLease(key);
      // Changes deferred while only the lease held it run now: the reader
      // hears the moved value (a `get` waits for it).
      void catchUp(h.entry);
      try {
        await h.ready;
      } catch (err) {
        h.release();
        throw err;
      }
      let left = false;
      return () => {
        if (left) return;
        left = true;
        const { linger } = opts;
        // The last reader leaving a live entry hands its hold to a lease, so
        // one coming back within `linger.ms` reads the held value. Muted
        // first: the watcher that left hears nothing more.
        if (
          linger !== undefined &&
          h.entry.holders === 1 &&
          !h.entry.closed &&
          entries.get(key) === h.entry
        ) {
          h.mute();
          lease(linger, key, h, "left");
          return;
        }
        h.release();
      };
    },
    async warm(key) {
      const { linger } = opts;
      if (linger === undefined) {
        throw new Error(`[watched-memo] ${name}: warm() needs \`linger\``);
      }
      if (renew(linger, key)) {
        // A reader is likely to come: run the pass the changes since are owed
        // now, not while they wait.
        const entry = entries.get(key);
        if (entry !== undefined) void catchUp(entry);
        return;
      }
      // A reader holds it now: its leaving leases it.
      const entry = entries.get(key);
      if (entry !== undefined && entry.holders > 0 && !entry.closed) return;
      const h = hold(key, () => {});
      if ("failed" in h) return h.failed;
      lease(linger, key, h, "warm");
      try {
        await h.ready;
      } catch (err) {
        // The open failed: the entry is closed, and so is the lease.
        if (leases.get(key)?.entry === h.entry) endLease(key);
        throw err;
      }
    },
    onLeasesChange(listener) {
      leaseListeners.add(listener);
      return () => {
        leaseListeners.delete(listener);
      };
    },
    async restoreLeases(records) {
      const linger = opts.linger;
      if (linger === undefined) {
        throw new Error(
          `[watched-memo] ${name}: restoreLeases() needs \`linger\``,
        );
      }
      // A lease's end crosses processes as a wall instant: it expires with
      // the world's time, a sleep included.
      const now = wallNow("expiry");
      const chosen = restorable(records, now, linger.max - leases.size);
      const failed: { key: string; error: unknown }[] = [];
      await Promise.all(
        chosen.map(async (r) => {
          const h = hold(r.key, () => {});
          if ("failed" in h) {
            await h.failed.catch((error: unknown) => {
              failed.push({ key: r.key, error });
            });
            return;
          }
          // Never past a full linger: a record from a stepped clock or
          // another `ms` must not outlive what this memo would grant.
          lease(linger, r.key, h, r.kind, Math.min(r.until - now, linger.ms));
          try {
            await h.ready;
          } catch (error) {
            // The open failed: the entry is closed, and so is the lease.
            if (leases.get(r.key)?.entry === h.entry) endLease(r.key);
            failed.push({ key: r.key, error });
          }
        }),
      );
      if (chosen.length > 0) markWait(`memo-leases-restored:${name}`);
      return { restored: chosen.length - failed.length, failed };
    },
    evict(key) {
      cache.delete(key);
    },
  };
}
