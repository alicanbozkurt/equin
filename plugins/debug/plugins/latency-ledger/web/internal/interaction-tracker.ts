import {
  asPerfMs,
  perfToEpoch,
} from "@plugins/primitives/plugins/perfs/plugins/page-clock/core";
import {
  pendingMountSnapshot,
  subscribePendingMounts,
} from "@plugins/network/plugins/live/plugins/live-state/web";
import {
  currentRoutePath,
  peekRoutePattern,
} from "@plugins/primitives/plugins/pane/web";
import { hashHex } from "@plugins/packages/plugins/string-hash/core";
import {
  readPageShown,
  subscribePageShown,
  type PageShown,
} from "@plugins/primitives/plugins/perfs/plugins/boot-trace/web";
import { clientLog } from "@plugins/primitives/plugins/log-channels/web";
import type { Interaction } from "../../core";
import {
  beginUserWait,
  type UserWait,
} from "@plugins/debug/plugins/slow-ops/plugins/sink/core";

// When is what the user just opened "on screen"?
//
// An interaction (a page load, or a click that opens another screen) ends when
// every list that started loading during it has its data, and that stays true for
// a short quiet window. The quiet window exists because the new screen's components
// mount a little after the click — its code may load lazily — so "nothing is
// loading" at the instant of the click means nothing yet. The DURATION recorded is
// up to the moment the last list got its data (plus one painted frame), not up to
// the end of the quiet window.

const QUIET_MS = 400;

/** A page load still waiting at its ready budget: what it waits for. */
export interface NotReady {
  /** The route pattern (`peekRoutePattern`), never the address bar. */
  route: string;
  /** Navigation start → now: the budget, give or take a timer's lateness. */
  elapsedMs: number;
  /** The budget it was judged against. */
  budgetMs: number;
  /**
   * What held the page: still waiting — the reads on screen with no answer
   * yet, most waited first; done — the read that answered last.
   */
  waitingFor: string[];
  /**
   * The load finished (past its budget) before it was told: a load that was
   * quiet at the budget — its reads not mounted yet (a slow bundle, lazy app
   * code) — and then took longer. `elapsedMs` is then its real duration.
   */
  done: boolean;
  /** The user wait this load is (sink's `beginUserWait`): its report's evidence key. */
  wait: { waitId: string; startedAt: number };
}
// A screen still waiting after this long is recorded as "at least this long".
const CAP_MS = 60_000;

interface Active {
  kind: Interaction["kind"];
  /**
   * `performance.now()` at the start. For the page load: when the visitor
   * asked for the page — navigation start (0), or a prerendered page's
   * activation.
   */
  startMs: number;
  startedTotalAtStart: number;
  hidden: boolean;
  /** `performance.now()` at which the count last reached zero, if it is zero now. */
  settledAtMs: number | null;
  quietTimer: ReturnType<typeof setTimeout> | null;
  capTimer: ReturnType<typeof setTimeout>;
  /** The ready-budget check, armed once per page load until it runs. */
  readyTimer: ReturnType<typeof setTimeout> | null;
  /** `onNotReady` was told about this load (at most once). */
  told: boolean;
  /** The ready budget this page load is judged against, from `startMs` (`null`: none). */
  budgetMs: number | null;
  /**
   * `performance.now()` when tracking began. For a page load that is when the
   * page's own code ran: a budget already spent by then was spent on the boot
   * (code download, boot snapshot), before any read could be asked.
   */
  trackedFromMs: number;
  /**
   * A page load's user wait (sink's `beginUserWait`): per-op findings while it
   * is pending are held as its evidence. Ended with the load, cancelled when
   * the tab was hidden in it (no person waited; it never alerts). Null for an
   * in-app navigation, which has no end-to-end alert to carry evidence.
   */
  wait: UserWait | null;
}

let active: Active | null = null;
let report: ((interaction: Interaction) => void) | null = null;
/** What a page load still waiting at its budget is handed to. */
export interface ReadyBudget {
  /** The budget, ms from navigation start — read as each page load begins. */
  budgetMs: () => number;
  /**
   * What the page waited for at `atMs` (the page's own clock, navigation
   * start = 0) when its budget ran out before its own code ran — the boot
   * steps, never the reads it asks for afterwards (they cannot have held it).
   */
  bootWaits: (atMs: number) => string[];
  onNotReady: (info: NotReady) => void;
}

let ready: ReadyBudget | null = null;

// A page on which an automation script forced a live read (live-state's
// `forcedTotal`: `forceRead`, or a read armed before load) shows states the
// script chose — a read held loading for the page's life, a failure that never
// happened. Pins last the page's life, so every interaction ending on it is
// deliberate: never told and not reported to the ledger — it measured the
// script, not the app. Dropped rather than recorded marked: an `Interaction`
// row only feeds percentiles, and no percentile wants a sample a script held
// open. Its user wait is ENDED, not cancelled: a cancelled wait releases the
// per-op items held for it to file reports of their own (the slow-op queue),
// while an ended one claims them as evidence (`during`) of an end-to-end
// report that is never filed — they are recorded, and file nothing. That is
// the truth of a forced page: what was slow on it happened while the script's
// state held the page, so none of it is a wait anyone had alone.
function forcedOnPage(): boolean {
  return pendingMountSnapshot().forcedTotal > 0;
}

function finish(a: Active, endMs: number, censored: boolean): void {
  if (active !== a) return;
  active = null;
  clearTimers(a);
  const forced = forcedOnPage();
  if (a.wait !== null) {
    if (a.hidden && !forced) a.wait.cancel();
    else a.wait.end();
  }
  const snap = pendingMountSnapshot();
  if (forced) {
    clientLog(
      "latency-ledger",
      `${a.kind} ${Math.round(Math.max(0, endMs - a.startMs))}ms route=${currentRoutePath()} forced (a script forced a live read on this page: not recorded)`,
    );
    return;
  }
  // A load quiet at its budget (nothing mounted yet) that then took longer
  // was never told at the budget: tell it now, with what answered last.
  // Not a load cut short (censored): a reload or a navigation left it, and
  // its row says "at least"; one still waiting was told at the budget.
  const durationMs = Math.max(0, endMs - a.startMs);
  if (
    a.kind === "page-load" &&
    !a.told &&
    !censored &&
    !a.hidden &&
    a.budgetMs !== null &&
    ready !== null &&
    durationMs >= a.budgetMs
  ) {
    a.told = true;
    ready.onNotReady({
      route: peekRoutePattern(),
      elapsedMs: durationMs,
      budgetMs: a.budgetMs,
      waitingFor: bootOverran(a)
        ? [
            ...ready.bootWaits(a.startMs + a.budgetMs),
            ...(snap.lastReleasedKey === null
              ? []
              : [`after boot: ${snap.lastReleasedKey}`]),
          ]
        : snap.lastReleasedKey === null
          ? []
          : [snap.lastReleasedKey],
      done: true,
      ...waitOf(a),
    });
  }
  // One line per page load / navigation — a handful a day. When a screen never
  // finished, the line names the lists it was still waiting for.
  clientLog(
    "latency-ledger",
    `${a.kind}${a.kind === "page-load" && a.startMs > 0 ? ` prerendered(shown at ${Math.round(a.startMs)}ms)` : ""} ${Math.round(Math.max(0, endMs - a.startMs))}ms route=${currentRoutePath()} lists=${snap.startedTotal - a.startedTotalAtStart}` +
      (censored
        ? ` CENSORED waiting-for=[${snap.pendingKeys.join(", ")}]`
        : "") +
      (a.hidden ? " hidden" : ""),
  );
  report?.({
    kind: a.kind,
    occurredAt: Date.now(),
    // The pattern, never the address bar: latency aggregates per screen, and
    // a URL carrying a DataView filter can be any length (the log line above
    // keeps the full path for whoever reads this tab's log).
    route: peekRoutePattern(),
    placeKey: hashHex(currentRoutePath()),
    durationMs: Math.max(0, endMs - a.startMs),
    hidden: a.hidden,
    censored,
    resourceCount: snap.startedTotal - a.startedTotalAtStart,
    lastResourceKey: snap.lastReleasedKey,
  });
}

// A page load always has its wait (`begin`); only a load is ever told.
function waitOf(a: Active): { wait: NotReady["wait"] } {
  if (a.wait === null)
    throw new Error("latency-ledger: a page load without its user wait");
  return { wait: { waitId: a.wait.id, startedAt: a.wait.startedAt } };
}

// The page's code ran only after its budget was spent: the boot held it.
function bootOverran(a: Active): boolean {
  return (
    a.kind === "page-load" &&
    a.budgetMs !== null &&
    a.trackedFromMs - a.startMs >= a.budgetMs
  );
}

function clearTimers(a: Active): void {
  if (a.quietTimer !== null) clearTimeout(a.quietTimer);
  if (a.readyTimer !== null) clearTimeout(a.readyTimer);
  clearTimeout(a.capTimer);
}

// The page load's ready budget: once, at the budget, a load still waiting for
// a read on screen (the count not at zero — a load settled and only sitting
// out its quiet window is ready) is handed to `onNotReady` with what it waits
// for. At the budget, not at the end: a page that never finishes, or a tab
// closed while it waits, is told all the same, and what it waited for is
// named while it still waits. A tab hidden at any point measures the browser
// (its timers throttled), so it is never told. A load whose code ran only
// after the budget (this tracker starts with the page's code) is told at once,
// naming its boot (`bootWaits`): the reads it has just asked for were not
// asked at the budget, so they cannot be what it waited for.
function armReady(a: Active): void {
  if (a.budgetMs === null) return;
  const budget = a.budgetMs;
  a.readyTimer = setTimeout(
    () => {
      a.readyTimer = null;
      if (active !== a || a.settledAtMs !== null) return;
      if (a.hidden || document.visibilityState === "hidden") return;
      // What it waits for is a read a script forced (`forcedOnPage`).
      if (forcedOnPage()) return;
      a.told = true;
      if (ready === null) return;
      ready.onNotReady({
        route: peekRoutePattern(),
        elapsedMs: performance.now() - a.startMs,
        budgetMs: budget,
        waitingFor: bootOverran(a)
          ? ready.bootWaits(a.startMs + budget)
          : pendingMountSnapshot().pendingKeys,
        done: false,
        ...waitOf(a),
      });
    },
    // Rounded up: a timer may fire up to ~1 ms early against
    // `performance.now()`, and a load told under its budget is dropped.
    Math.max(0, Math.ceil(budget - (performance.now() - a.startMs)) + 1),
  );
}

function armQuiet(a: Active): void {
  if (a.quietTimer !== null) clearTimeout(a.quietTimer);
  a.quietTimer = setTimeout(() => {
    a.quietTimer = null;
    if (a.settledAtMs !== null) finish(a, a.settledAtMs, false);
  }, QUIET_MS);
}

function onCount(pending: number): void {
  const a = active;
  if (a === null) return;
  if (pending > 0) {
    // Something started loading again: not settled after all.
    a.settledAtMs = null;
    if (a.quietTimer !== null) {
      clearTimeout(a.quietTimer);
      a.quietTimer = null;
    }
    return;
  }
  if (a.settledAtMs !== null) return;
  // Data is in the cache now; it is on screen one frame later. A hidden tab gets
  // no animation frame at all (that is how a 26-minute "page load" was once
  // recorded), so there the cache time is the end.
  a.settledAtMs = performance.now();
  if (document.visibilityState === "visible") {
    requestAnimationFrame(() => {
      if (active === a && a.settledAtMs !== null)
        a.settledAtMs = performance.now();
    });
  }
  armQuiet(a);
}

function begin(
  kind: Interaction["kind"],
  startMs: number,
  hiddenSinceStart = false,
): void {
  // A new interaction cuts the previous one short. It is recorded, as "at least
  // this long": a user who leaves a slow screen because it is slow must not make
  // that screen's sample disappear.
  if (active !== null) finish(active, performance.now(), true);
  const snap = pendingMountSnapshot();
  const a: Active = {
    kind,
    startMs,
    startedTotalAtStart: kind === "page-load" ? 0 : snap.startedTotal,
    hidden: hiddenSinceStart || document.visibilityState === "hidden",
    settledAtMs: null,
    quietTimer: null,
    capTimer: setTimeout(() => finish(a, performance.now(), true), CAP_MS),
    readyTimer: null,
    told: false,
    budgetMs: kind === "page-load" && ready !== null ? ready.budgetMs() : null,
    trackedFromMs: performance.now(),
    wait:
      kind === "page-load"
        ? beginUserWait("page-load", perfToEpoch(asPerfMs(startMs)))
        : null,
  };
  active = a;
  armReady(a);
  onCount(snap.pending);
}

/**
 * The page is going away: record the interaction still in flight as "at least
 * this long" (censored). Without it a page that unloads before its lists
 * settle — every reload of a tab reloading faster than its page loads — would
 * leave no row at all, and a reload loop would be invisible exactly when it is
 * at its worst.
 */
export function cutActiveInteraction(): void {
  if (active !== null) finish(active, performance.now(), true);
}

/**
 * Start tracking. `onInteraction` receives every finished page load and
 * navigation; `readyBudget` a page load still waiting at its budget.
 * Returns the teardown.
 */
export function startInteractionTracking(
  onInteraction: (interaction: Interaction) => void,
  readyBudget?: ReadyBudget,
): () => void {
  report = onInteraction;
  ready = readyBudget ?? null;
  const unsubscribe = subscribePendingMounts(onCount);
  const onVisibility = (): void => {
    if (active !== null && document.visibilityState === "hidden")
      active.hidden = true;
  };
  const onNavigate = (): void => begin("navigate", performance.now());
  document.addEventListener("visibilitychange", onVisibility);
  // `shell:navigate` is every programmatic in-app navigation; `popstate` is the
  // browser's back and forward buttons.
  window.addEventListener("shell:navigate", onNavigate);
  window.addEventListener("popstate", onNavigate);
  // The page load itself, from when the visitor asked for it (boot-trace's
  // `readPageShown`): navigation start, or a prerendered page's activation —
  // a page still prerendering starts its load when it is shown, so what it
  // did before is no one's wait and what it still has to do is. A page the
  // records say was hidden since (before this code ran) is never told.
  const beginPageLoad = (shown: PageShown): void => {
    if (shown.kind === "not-shown-yet") return;
    begin("page-load", shown.fromMs, shown.kind === "hidden");
  };
  let stopShown = (): void => undefined;
  const shown = readPageShown();
  if (shown.kind === "not-shown-yet") {
    stopShown = subscribePageShown(() => {
      const now = readPageShown();
      if (now.kind === "not-shown-yet") return;
      stopShown();
      stopShown = () => undefined;
      beginPageLoad(now);
    });
  } else beginPageLoad(shown);
  return () => {
    stopShown();
    unsubscribe();
    document.removeEventListener("visibilitychange", onVisibility);
    window.removeEventListener("shell:navigate", onNavigate);
    window.removeEventListener("popstate", onNavigate);
    if (active !== null) {
      clearTimers(active);
      active.wait?.cancel();
      active = null;
    }
    report = null;
    ready = null;
  };
}
