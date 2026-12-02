// ---------------------------------------------------------------------------
// Back claims — an open sheet or mode takes ONE press of Back, the way an
// Android app closes its sheet or leaves selection mode before it navigates.
//
// The browser has no "Back was pressed" event: Back moves through session
// history and fires `popstate`. So while something claims Back, the page
// holds one extra history entry on top — a SENTINEL: the current entry
// duplicated (same URL, same state) plus a marker. Back leaves the sentinel
// for the entry below it, which shows the same screen; the popstate is
// consumed here (the pane router never sees it) and the top claim closes.
//
// Nothing is ever unwound with `history.back()` when a claim closes by other
// means (✕, Escape, a tap on the scrim): a back() racing the next pushState
// is exactly the kind of async history bug that cannot be tested away.
// Instead the sentinel is left in place, STALE, and handled lazily:
//
//   • the next navigation (a push) REPLACES a stale sentinel instead of
//     pushing after it, so history reads as if no sentinel had existed;
//   • a Back that leaves a stale sentinel for the entry under it is skipped
//     on through: the sentinel holds the screen that entry showed (or a
//     version of it rewritten in place — a replace, never a step of its
//     own), so the press would change nothing a user means by Back; likewise
//     a Forward from that entry onto its identical sentinel.
//
// The marker carries a fingerprint of the entry the sentinel was pushed over
// (its base), so "identical" is a fact read off the entries, not a guess.
// ---------------------------------------------------------------------------

/** The `history.state` key a sentinel entry carries. */
export const BACK_CLAIM_MARK = "backClaim";

interface Marker {
  /** Which arming wrote this sentinel. */
  id: string;
  /** The fingerprint of the entry the sentinel was pushed over. */
  base: string;
}

/** One history entry as the page sees it. */
interface Entry {
  url: string;
  state: unknown;
}

/** A registered claim: what closes on Back, and the surface it sits in. */
export interface Claim {
  /** The tab the claim's surface belongs to; `undefined` outside any tab. */
  tabId: string | undefined;
  onBack(): void;
}

/** The page the claims act on: `window`, or a stand-in in tests. */
export interface BackClaimHost {
  readonly history: Pick<
    History,
    "state" | "pushState" | "replaceState" | "back" | "forward" | "go"
  >;
  readonly location: Pick<Location, "pathname" | "search" | "hash">;
  /** Runs `fn` on a later task (a navigation in the same task lands first). */
  later(fn: () => void): void;
}

export type HistoryMode = "push" | "replace";

export interface BackClaims {
  /** Register a claim; the disposer releases it. */
  add(claim: Claim): () => void;
  /**
   * The router's `popstate`, seen first: `true` when it was a claim's Back
   * or a skip over a stale sentinel — the router must not restore from it.
   */
  interceptPopState(): boolean;
  /**
   * Adjust a history write about to be made: a push over a sentinel replaces
   * it, a replace keeps its marker.
   */
  routeWrite<S>(change: { state: S; mode: HistoryMode }): {
    state: S;
    mode: HistoryMode;
  };
  /** A history write was made (the router's `shell:navigate`). */
  noteWrite(): void;
  /**
   * Go back one screen, past any sentinel — a visible Back control, which
   * must navigate even while something claims the system Back.
   */
  navigateBack(): void;
  /**
   * Install which tabs' claims count: the tabs layer answers `false` for a
   * tab of the page's tab set kept mounted in the background. A claim with
   * no tab, or in a tab the layer does not own (an embedded app), counts.
   */
  setTabGate(counts: (tabId: string) => boolean): () => void;
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function markerOf(state: unknown): Marker | null {
  if (!isRecord(state)) return null;
  const m = state[BACK_CLAIM_MARK];
  if (!isRecord(m) || typeof m.id !== "string" || typeof m.base !== "string")
    return null;
  return { id: m.id, base: m.base };
}

/** The state without its marker. */
function stripped(state: unknown): unknown {
  if (!isRecord(state) || !(BACK_CLAIM_MARK in state)) return state;
  const { [BACK_CLAIM_MARK]: _mark, ...rest } = state;
  return rest;
}

/** A key-order-independent serialization, for comparing entries. */
function stable(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stable).join(",")}]`;
  if (isRecord(v))
    return `{${Object.keys(v)
      .sort()
      .filter((k) => v[k] !== undefined)
      .map((k) => `${JSON.stringify(k)}:${stable(v[k])}`)
      .join(",")}}`;
  return JSON.stringify(v ?? null);
}

/** What an entry shows: its URL and its state, marker aside. */
function fingerprint(entry: Entry): string {
  return `${entry.url} ${stable(stripped(entry.state))}`;
}

/** A sentinel that only duplicates the entry it was pushed over. */
function isDuplicate(entry: Entry): boolean {
  const m = markerOf(entry.state);
  return m !== null && m.base === fingerprint(entry);
}

export function createBackClaims(host: BackClaimHost): BackClaims {
  const claims: Claim[] = [];
  let tabCounts: (tabId: string) => boolean = () => true;
  /** The sentinel whose Back belongs to the claims, or none. */
  let armedId: string | null = null;
  /** The entry the page was on before the latest traversal or write. */
  let lastSeen: Entry = read();
  let nextId = 0;
  let syncQueued = false;

  function read(): Entry {
    const { pathname, search, hash } = host.location;
    return { url: pathname + search + hash, state: host.history.state };
  }

  function eligible(): Claim[] {
    return claims.filter((c) => c.tabId === undefined || tabCounts(c.tabId));
  }

  /** Bring the history in line with the claims, on a later task. */
  function scheduleSync(): void {
    if (syncQueued) return;
    syncQueued = true;
    host.later(() => {
      syncQueued = false;
      sync();
    });
  }

  function sync(): void {
    if (eligible().length === 0) {
      // The sentinel stays, stale: unwinding it would race the next write.
      armedId = null;
      return;
    }
    const current = read();
    const marker = markerOf(current.state);
    if (marker !== null) {
      // Already on a sentinel — ours, or one a reload left: it is the one.
      armedId = marker.id;
      return;
    }
    const id = `${Date.now().toString(36)}-${nextId++}`;
    const state = {
      ...(isRecord(current.state) ? current.state : {}),
      [BACK_CLAIM_MARK]: { id, base: fingerprint(current) } satisfies Marker,
    };
    host.history.pushState(state, "", current.url);
    armedId = id;
    lastSeen = read();
  }

  function add(claim: Claim): () => void {
    claims.push(claim);
    scheduleSync();
    return () => {
      const at = claims.indexOf(claim);
      if (at >= 0) claims.splice(at, 1);
      scheduleSync();
    };
  }

  function interceptPopState(): boolean {
    const prev = lastSeen;
    const next = read();
    lastSeen = next;
    const left = markerOf(prev.state);
    const landed = markerOf(next.state);

    if (armedId !== null && left?.id === armedId) {
      armedId = null;
      const top = eligible().at(-1);
      // Back from the armed sentinel onto its base: the claim's press. (Any
      // other move — a jump of several entries — is a navigation.)
      if (top !== undefined && fingerprint(next) === left.base) {
        // The sentinel may have been rewritten in place while it was on top
        // (a pane's params replaced): the screen shows IT, so the entry the
        // page is on now says so too.
        if (!isDuplicate(prev)) {
          host.history.replaceState(stripped(prev.state), "", prev.url);
          lastSeen = read();
        }
        top.onBack();
        scheduleSync();
        return true;
      }
      scheduleSync();
      return false;
    }

    // Back from a stale sentinel onto its base changes nothing a user means
    // by Back (the same screen, or its version before a replace): carry on.
    if (left !== null && fingerprint(next) === left.base) {
      host.history.back();
      return true;
    }
    if (
      landed !== null &&
      isDuplicate(next) &&
      fingerprint(prev) === landed.base
    ) {
      host.history.forward();
      return true;
    }
    scheduleSync();
    return false;
  }

  function routeWrite<S>(change: { state: S; mode: HistoryMode }): {
    state: S;
    mode: HistoryMode;
  } {
    const current = read();
    const marker = markerOf(current.state);
    if (marker === null) return change;
    if (change.mode === "push") {
      // A navigation from a sentinel takes its place: the entry under it
      // already holds the screen being left. Claims still open get a fresh
      // sentinel over the new entry.
      if (armedId === marker.id) armedId = null;
      scheduleSync();
      // Only a duplicate may be replaced — a sentinel rewritten in place is
      // the one entry holding what is on screen now.
      return isDuplicate(current) ? { ...change, mode: "replace" } : change;
    }
    // Rewritten in place, it stays the sentinel it was.
    if (!isRecord(change.state)) return change;
    return {
      ...change,
      state: { ...change.state, [BACK_CLAIM_MARK]: marker } as S,
    };
  }

  function noteWrite(): void {
    lastSeen = read();
    // A write may have moved focus to another tab, with claims of its own.
    scheduleSync();
  }

  function navigateBack(): void {
    const current = read();
    // From a sentinel (armed or stale), the screen before this one is two
    // entries down — the one under it is this screen, or its version before a
    // replace. `interceptPopState` sees a jump, not a claim's press.
    if (markerOf(current.state) !== null) host.history.go(-2);
    else host.history.back();
  }

  function setTabGate(counts: (tabId: string) => boolean): () => void {
    const previous = tabCounts;
    tabCounts = counts;
    scheduleSync();
    return () => {
      tabCounts = previous;
    };
  }

  return {
    add,
    interceptPopState,
    routeWrite,
    noteWrite,
    navigateBack,
    setTabGate,
  };
}
