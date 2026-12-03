// An unhandled rejection raised in another JavaScript world, which is never
// the page's code.
//
// A browser extension's content script runs in an isolated world: same DOM,
// its own globals (its own `Promise`, `Error`, …). Chromium and Firefox never
// hand that world's unhandled rejections to the page; WebKit does: the page's
// `unhandledrejection` listener receives them, with a `promise` that is NOT an
// instance of the page's `Promise` (measured in Playwright WebKit: a
// rejection from an isolated world arrives with `e.promise instanceof Promise`
// false; one of the page's own, true; Chromium and Firefox deliver only the
// page's). Every promise the page's code makes is of its own realm (its
// workers' and frames' rejections fire on their own globals, never here), so a
// rejection whose promise is of another realm is provably someone else's.
//
// equin.ai/demo, iOS Safari, 2026-12-03: Dark Reader's image analysis rejects
// with the bare string `Unable to load image <data URL>` after serializing the
// logo's inline <svg> (report-1796282800-39etwd, report-1796282800-eqa1u0).
// Stackless and not an Error, nothing else told it apart from ours. The
// verdict downgrades, it never mutes: the report is still filed, as
// reports/crash's `[not our code]`.

// The realm's built-in prototype, read from an async function's promise: a
// script that reassigns `window.Promise` (a polyfill, a zone patch) cannot move
// it, so it never turns the page's own rejections foreign.
const PAGE_PROMISE_PROTOTYPE: object = Object.getPrototypeOf(
  (async () => undefined)(),
);

/** Whether a rejection's promise was made in another JavaScript world than this page's. */
export function isForeignRealmRejection(e: PromiseRejectionEvent): boolean {
  return !PAGE_PROMISE_PROTOTYPE.isPrototypeOf(e.promise);
}
