import {
  clockOffset,
  type ClockOffset,
} from "@plugins/primitives/plugins/perfs/plugins/page-clock/core";
import { moduleLoadFailureOf } from "./module-load-failure";

// Whether this page could reach the network while a load ran — and waiting for
// it to again.
//
// A browser drops a page's module downloads when the page loses its reach:
// the tab is hidden (a phone freezes a backgrounded browser's network), the
// device goes offline or to sleep, or the page starts a navigation (from
// `beforeunload` on, before it is hidden). The import then rejects
// ("Failed to fetch dynamically imported module", WebKit's "Importing a module
// script failed") exactly as it would for a file the server failed to serve.
// equin.ai's edge access log showed it is the former: every such failure lined
// up with the visitor's browser cancelling its requests or going silent until
// QUIC's idle timeout, never with the box failing to answer (2026-11-19). A demo
// boot is ~2,700 files over a minute or two, so a visitor who switches apps
// mid-load lost the demo, and the dying load was reported as our crash.
//
// So a load that failed after the page lost its reach is the visitor's network,
// not an answer: it is asked again once the page is visible and online
// (`loadAcrossReachLoss`), never on a timer. One that fails while the page kept
// its reach throws at once — a missing file, an evaluation error, a server
// failing to serve stay as loud as before, and so does a reload that fails
// again after the page came back.
//
// Only a FETCH failure is asked again (`module-load-failure.ts`): it is the one
// answer the network can explain. A graph that arrived and does not link, or a
// module whose code threw, is the browser's answer about the bytes it has —
// asked again it answers the same, and in Firefox worse: a link that failed
// inside an import cycle leaves the cycle unable to link again, so the retry
// came back "Module function declarations have already been instantiated"
// instead of the real missing export (equin.ai, 2026-11-22).
//
// A sleep fires none of those events: a laptop closed with the tab in front
// stays "visible" and "online" throughout. Its requests in flight die with
// their connections (the server idles them out while the machine sleeps) and
// reject the moment it wakes. equin.ai's edge log showed exactly that for a
// Firefox visitor on /foundations (2026-11-19): the page's load stopped
// mid-way at 13:34:43, nothing for 39 minutes, then at 14:13:54 the rest of
// its chunks arrived and the shared-ws worker and an idle page-body preload
// failed — the two loads in flight when the lid closed. So a sleep is read
// from the page's two clocks instead: the wall clock runs on through it, the
// performance timeline pauses (`primitives/perfs/page-clock`), and their
// offset grows by the time asleep.
//
// WebKit tells the page nothing when a navigation starts. iOS never fires
// `beforeunload` (every iOS browser is WebKit), and desktop WebKit skips it
// for a navigation to another site. Yet WebKit, like Firefox, rejects every
// import in flight ~5 ms after the navigation starts, the page still visible,
// before any `pagehide` — and, for a navigation within the site, refuses every
// request the page makes after it ("Load failed", in ~1 ms). Measured in
// Playwright WebKit (2026-12-02): link, reload and location.href within the
// site all refuse a fetch of the page's own host; a navigation to another
// site lets the page load on (an import asked again loads). equin.ai/, iOS
// Chrome at 21:10:33 UTC: the page left 0.9 s into its load, its import of
// isle's buildings failed and was reported as our crash
// (report-1796245894-6h7bxa, and the bare imports' report-1794609421-fk1a49).
//
// So a fetch failure the page saw no loss of reach for is not judged on its
// sentence: the page asks its own host whether it answers (`askPageHost`).
// No answer → the page cannot reach its host right now, which is a loss of
// reach like any other: the load waits for the next sign
// the page could fetch again (`whenReachMayReturn`), and a page that leaves
// never settles it. An answer → the browser's sentence still says nothing
// (WebKit names no module and words a cancel and a failure alike), so the
// load is asked again, once; a second failure with the host answering is
// the module's, and throws.
//
// A worker (the demo's in-browser server is a SharedWorker serving every tab)
// has no visibility of its own, but it does go offline and to sleep with the
// device: its `offline` events and its two clocks say so, as a page's do, so
// its loads (an icon set imported on a miss) are asked again the same way.
// Off a browser (bun) there is no reach to lose: the wrapper is a plain call.

/**
 * How far the clocks must drift apart during a load to say the device slept.
 * They agree to well under a millisecond while it is awake (a busy main thread
 * moves both); a small wall-clock correction (NTP) stays below this.
 */
const SLEEP_MIN_MS = 2_000;

// Page-global by design: the page's visibility and connectivity are one fact
// for the whole document, observed once.
let reachLosses = 0;
let reachRetries = 0;
let watching = false;
/**
 * A navigation started (`beforeunload`) and the page has not shown it stayed
 * since — see {@link isCancelledByNavigation}.
 */
let navigating = false;

function onPage(): boolean {
  return typeof document !== "undefined" && typeof window !== "undefined";
}

function inWorker(): boolean {
  const scope = (globalThis as { WorkerGlobalScope?: unknown })
    .WorkerGlobalScope;
  return typeof scope === "function" && globalThis instanceof scope;
}

/** A browser realm whose reach can be lost: a page, or a worker. */
function inBrowser(): boolean {
  return onPage() || inWorker();
}

function canFetchNow(): boolean {
  if (!onPage()) return navigator.onLine;
  return document.visibilityState !== "hidden" && navigator.onLine;
}

function watch(): void {
  if (watching) return;
  watching = true;
  const lost = () => {
    reachLosses++;
  };
  // A worker's global scope fires `offline` as a window does.
  globalThis.addEventListener("offline", lost);
  if (!onPage()) return;
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") lost();
  });
  // Page Lifecycle (Chromium): a frozen page's loads are cancelled.
  document.addEventListener("freeze", lost);
  // A navigation cancels the page's loads as it STARTS, before `pagehide`:
  // Firefox rejects every import in flight right after `beforeunload`, the
  // page still visible ("error loading dynamically imported module",
  // measured in Playwright Firefox: +1–17 ms after `beforeunload`, `pagehide`
  // later — at once for a fast next page, seconds later for a slow one). It
  // does so for a navigation that never leaves too (a download link). So the
  // loss is counted here: a page that leaves never settles the retry, and one
  // that stays (a download, a slow next page) loads it again at once — it is
  // still visible. equin.ai/foundations, Windows Firefox: a visitor leaving
  // 3 s into the load reported the idle body preload the navigation cancelled
  // (report-1794609421-fk1a49, 2026-11-30).
  // A `beforeunload` listener keeps the page eligible for the back/forward
  // cache (measured in Playwright Firefox with it on: `pageshow` persisted).
  const leaving = () => {
    lost();
    navigating = true;
  };
  window.addEventListener("beforeunload", leaving);
  // Again at `pagehide`: a click while a slow next page loads clears the flag
  // (`stayed`), and the page leaving after it must still set it.
  window.addEventListener("pagehide", leaving);
  // What shows a navigation did not take the page away (a download link, a
  // `mailto:`, a "Leave page?" answered Stay): the visitor pointing at it
  // again, or the page shown again from the back/forward cache. Not a key: a
  // page-wide keydown listener hears every surface's keystrokes
  // (shortcuts/no-window-key-listener), and a keyboard-only visitor is only
  // spared the report of a bare import that fails before their next click.
  const stayed = () => {
    navigating = false;
  };
  window.addEventListener("pointerdown", stayed, { capture: true });
  window.addEventListener("pageshow", stayed);
}

/**
 * Whether `err` is a module load a navigation of this page cancelled: a FETCH
 * failure (`moduleLoadFailureOf`) while a navigation is under way — from
 * `beforeunload` until the visitor points at the page again (`pointerdown`) or
 * it is shown again from the back/forward cache.
 *
 * For the imports nothing asks again: a bare `import()` whose rejection no
 * code handles reaches the crash collector, which files no report for this
 * (reports/crash). Firefox rejects every import in flight as a navigation
 * starts, and a bare import of a module a wrapped load is fetching rejects
 * with it, so a visitor leaving mid-load was reported as a crash
 * (equin.ai/foundations, report-1794609421-fk1a49). A load that can be asked
 * again goes through {@link loadAcrossReachLoss} instead.
 *
 * Compensates for: `import()` has 190+ bare call sites in page code (and in
 * the packages it bundles), so no single call site can say a cancelled one is
 * not a crash (task-1796017489-x1ctl3: route every page import through one
 * loader).
 */
export function isCancelledByNavigation(err: unknown): boolean {
  if (!onPage()) return false;
  watch();
  return navigating && moduleLoadFailureOf(err) === "fetch";
}

// Watched from the moment this module evaluates in a page: a navigation that
// starts before any load took a mark is still seen.
if (onPage()) watch();

/** Whether the page's own host answers HTTP right now (any status counts). */
export type HostReachAnswer = "answered" | "no-answer";

/**
 * Asks the page's own host whether it answers: a HEAD of its root, never
 * cached, never followed — any HTTP answer, whatever its status, is an answer
 * (a redirect resolves as one). Only a fetch that got no answer at all (the
 * browser refused it, or the network did) is `no-answer`. The plugin runtime
 * asks it itself, before any plugin or transport has loaded: a boot-time load
 * fails exactly when nothing else could ask. Off a page, nothing is asked.
 */
export async function askPageHost(): Promise<HostReachAnswer | null> {
  if (!onPage()) return null;
  try {
    await fetch(new URL("/", window.location.origin), {
      method: "HEAD",
      cache: "no-store",
      redirect: "manual",
    });
    return "answered";
  } catch (err) {
    // fetch's one rejection for a request that got no answer.
    if (err instanceof TypeError) return "no-answer";
    throw err;
  }
}

/**
 * Resolves at the next sign the page could fetch again, after its host gave
 * no answer while it looked visible and online: back online, shown again
 * (`visibilitychange`, `pageshow`), or the visitor pointing at it. Never a
 * timer, and never at once — `whenPageCanFetch` would resolve now and spin a
 * load the browser keeps refusing. A page that is leaving never resolves it.
 */
function whenReachMayReturn(): Promise<void> {
  return new Promise((resolve) => {
    const signs: [EventTarget, string][] = [
      [window, "online"],
      [window, "pageshow"],
      [window, "pointerdown"],
      [document, "visibilitychange"],
    ];
    const done = () => {
      for (const [target, type] of signs)
        target.removeEventListener(type, done, { capture: true });
      void whenPageCanFetch().then(resolve);
    };
    for (const [target, type] of signs)
      target.addEventListener(type, done, { capture: true });
  });
}

/** How many loads this realm asked again after losing its reach. */
export function pageReachRetries(): number {
  return reachRetries;
}

/** A point in the page's reach history, to ask later whether it was lost since. */
export interface ReachMark {
  readonly losses: number;
  /** The page's clock offset then: it grows by every sleep since. */
  readonly offset: ClockOffset;
}

export function markPageReach(): ReachMark {
  if (!inBrowser()) return { losses: 0, offset: clockOffset() };
  watch();
  return { losses: reachLosses, offset: clockOffset() };
}

/**
 * Did the page lose its reach since `mark` — hidden, offline, frozen, asleep or
 * leaving while the load ran? Only a loss SEEN during the load counts: a page that was
 * already offline (`navigator.onLine` is false on a laptop with Wi-Fi off, yet
 * localhost answers) keeps failing loudly instead of waiting for an `online`
 * that may never come.
 */
export function pageReachLostSince(mark: ReachMark): boolean {
  if (!inBrowser()) return false;
  return (
    reachLosses !== mark.losses || clockOffset() - mark.offset >= SLEEP_MIN_MS
  );
}

/**
 * Resolves once the page is visible and online — at once if it is. A page that
 * never comes back (closed, navigated away) never resolves it: nothing after it
 * runs, which is right for a load nobody will see.
 */
export function whenPageCanFetch(): Promise<void> {
  if (!inBrowser() || canFetchNow()) return Promise.resolve();
  if (!onPage()) {
    return new Promise((resolve) => {
      const check = () => {
        if (!canFetchNow()) return;
        globalThis.removeEventListener("online", check);
        resolve();
      };
      globalThis.addEventListener("online", check);
    });
  }
  return new Promise((resolve) => {
    const check = () => {
      if (!canFetchNow()) return;
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("online", check);
      window.removeEventListener("pageshow", check);
      resolve();
    };
    document.addEventListener("visibilitychange", check);
    window.addEventListener("online", check);
    window.addEventListener("pageshow", check);
  });
}

/**
 * `load()`, asked again each time it failed to FETCH after the page lost its
 * reach — once the page is visible and online again — or while its host gave
 * no answer (`askPageHost`) — at the next sign it could fetch again. A
 * fetch failure while the host answers is asked again once, then thrown; one
 * that is not a fetch failure (a link or evaluation error) is thrown at once.
 * Each further attempt needs a new loss of reach, so this never loops on its
 * own.
 */
export async function loadAcrossReachLoss<T>(
  load: () => Promise<T>,
): Promise<T> {
  // Asked again once already because the host answered (see the header).
  let askedWithHostUp = false;
  for (;;) {
    const mark = markPageReach();
    try {
      return await load();
    } catch (err) {
      if (moduleLoadFailureOf(err) !== "fetch") throw err;
      if (pageReachLostSince(mark)) {
        console.warn(
          "[plugin] a load failed while the page was hidden, offline, asleep or leaving — loading it again once the page is back",
          err,
        );
        reachRetries++;
        await whenPageCanFetch();
        continue;
      }
      const answer = await askPageHost();
      if (answer === null) throw err;
      if (answer === "no-answer" || pageReachLostSince(mark)) {
        console.warn(
          "[plugin] a load failed while the page could not reach its host (a navigation under way, or the network) — loading it again at the next sign the page can fetch",
          err,
        );
        reachRetries++;
        await whenReachMayReturn();
        continue;
      }
      if (askedWithHostUp) throw err;
      askedWithHostUp = true;
    }
  }
}

// --- a worker that relaunches after reach loss --------------------------------
//
// A SharedWorker's script is a load like any other: a page that loses its reach
// while the worker loads (a sleep, mostly — a laptop closed mid-boot kills the
// script's request with its connection) gets the worker's `error` event, which
// reads exactly like a script the server failed to serve or a worker that
// crashed. `loadAcrossReachLoss` cannot wrap it (a worker is not a promise:
// it errors through an event, and a relaunch is a new worker), so each
// SharedWorker a page starts goes through a `WorkerRelaunch` instead, which
// judges the launch's error by the same rule `loadAcrossReachLoss` judges an
// import's: every launch is marked; an error after the page lost its reach
// since starts the worker again once the page is back; an error the page saw
// no loss for asks the page's host whether it answers (`askPageHost`) — no
// answer waits for the next sign of reach, an answer starts it again ONCE,
// and a second error with the host answering fails loudly. A worker's `error`
// carries no detail at all (no fetch / evaluation distinction), so the one
// retry is what tells a dropped request from a script that cannot load.
//
// That second half is what a network blip with no event needed: equin.ai/,
// Windows Edge, 12-07 16:03:45 UTC: two of the page's imports failed to fetch
// at once, the page visible and online, and asked the host (two HEAD / in the
// edge log, both answered) and loaded on their retry — while the watchdog
// SharedWorker that failed in the same instant was judged at once and
// reported as our crash (report-1796659491-r8w8xz). Its script was served
// fine (200, no imports).
//
// A relaunch takes a new generation, which the caller puts in the worker's
// name: Firefox hands a SharedWorker made with the failed one's name within a
// few ms of the error to the dying instance, which never loads, errors or
// answers (measured in Playwright's Firefox 159: the same name hangs at 0–1 ms,
// starts from 5 ms on; another name starts at once). Tabs that woke from the
// same sleep each relaunch once, so they still share generation 1's worker.

/** One start of a worker: the generation its name carries, and the page's reach then. */
export interface WorkerLaunch {
  /** 0 for the first launch, +1 per relaunch. */
  readonly generation: number;
  readonly reach: ReachMark;
  /**
   * This launch is the one retry after an error while the page's host
   * answered: another such error fails.
   */
  readonly retryWithHostUp: boolean;
}

/** What the caller does with a failed launch's verdict. */
export interface WorkerRecovery {
  /**
   * Start the worker again — the next `launch()`, on a new generation. Called
   * later (once the page can fetch, or after the host probe), so it decides
   * for itself whether it is still wanted (the caller may have closed
   * meanwhile), and launches synchronously if it is.
   */
  relaunch(): void;
  /**
   * The worker failed while the page kept its reach and its host answered,
   * after its one retry: fail loudly (throw). Called on a task of its own,
   * so its throw is an uncaught error, as a throw from the worker's `error`
   * handler was — the page's crash collector files it.
   */
  fail(): void;
}

export interface WorkerRelaunch {
  /** Mark a launch, just before the worker is constructed (name it by `generation`). */
  launch(): WorkerLaunch;
  /** `launch`'s worker failed to load or crashed: judge it (see the header) and recover or fail. */
  recover(launch: WorkerLaunch, recovery: WorkerRecovery): void;
}

/** Runs a recovery's `fail` on a task of its own: its throw reaches the page's error handler, never a promise chain. */
function failOnItsOwnTask(fail: () => void): void {
  setTimeout(fail, 0);
}

/** A relaunch policy for one worker the page starts (`what` names it in the warning). */
export function createWorkerRelaunch(what: string): WorkerRelaunch {
  let generation = 0;
  // Set only while `relaunch` runs after a host-up error: the launch it makes
  // is that error's one retry.
  let relaunchingWithHostUp = false;
  const again = (hostUp: boolean, relaunch: () => void): void => {
    relaunchingWithHostUp = hostUp;
    try {
      relaunch();
    } finally {
      relaunchingWithHostUp = false;
    }
  };
  return {
    launch: () => ({
      generation,
      reach: markPageReach(),
      retryWithHostUp: relaunchingWithHostUp,
    }),
    recover(launch, { relaunch, fail }) {
      // At once, not when the verdict is in: any launch from here on (a
      // bfcache restore re-attaching during the host probe) takes a new name,
      // never the failed one's (Firefox would hand it the dying instance).
      generation = Math.max(generation, launch.generation + 1);
      if (pageReachLostSince(launch.reach)) {
        console.warn(
          `${what}: the worker failed to load while the page was hidden, offline, asleep or leaving — starting it again once the page is back`,
        );
        reachRetries++;
        void whenPageCanFetch().then(() => again(false, relaunch));
        return;
      }
      void askPageHost().then(async (answer) => {
        if (answer === null) {
          failOnItsOwnTask(fail);
          return;
        }
        if (answer === "no-answer" || pageReachLostSince(launch.reach)) {
          console.warn(
            `${what}: the worker failed to load while the page could not reach its host (a navigation under way, or the network) — starting it again at the next sign the page can fetch`,
          );
          reachRetries++;
          await whenReachMayReturn();
          again(false, relaunch);
          return;
        }
        if (launch.retryWithHostUp) {
          failOnItsOwnTask(fail);
          return;
        }
        console.warn(
          `${what}: the worker failed to load while the page kept its reach and its host answers — starting it again once`,
        );
        reachRetries++;
        again(true, relaunch);
      });
    },
  };
}
