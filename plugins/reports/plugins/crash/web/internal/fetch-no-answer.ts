import { EndpointNetworkError } from "@plugins/infra/plugins/endpoints/core";
import type { HostReach } from "@plugins/infra/plugins/health/web";
import { FetchRequestError } from "@plugins/primitives/plugins/networking/plugins/request-guard/core";
import { moduleLoadFailureOf } from "@plugins/framework/plugins/web-sdk/core";

// A request that got no HTTP answer at all, thrown where nothing caught it.
//
// A page's fetch rejects with a TypeError when no answer came back: the
// visitor's network dropped, a phone suspended its backgrounded tab's network,
// the host itself is unreachable — or the request is one the browser refuses
// to send or read (CORS, a blocked mixed-content URL, an extension). The page
// cannot tell those apart from the error alone. It can ask: whether its own
// host answers HTTP right now (`reachHost`, infra/health — the same signal the
// live-state wedge watchdog files on).
//
// - The host answers → the network is up and this request still failed: the
//   request is what is wrong. Filed, as before.
// - No answer either → the visitor's link (or the whole host) is down. Not a
//   bug of the page, and a report that could only reach us once the link came
//   back (equin.ai, 2026-11-18 00:35:17 UTC: an analytics beacon of a visitor
//   offline for 4 min; 2026-11-18 18:13 UTC: a Firefox Android visitor's beacon
//   from a backgrounded tab). Warned to the console, not filed.
//
// A backstop only: a caller to whom a lost send is harmless (the telemetry
// beacons) catches its own loss (`isLostInTransit`, infra/endpoints) and never
// reaches here. Never add one more kind of loss to this file: fix the caller.
//
// One kind is here because its callers cannot be fixed one by one yet: an
// `import()` whose module the browser never got (`moduleLoadFailureOf` →
// `fetch`). WebKit rejects every import in flight as a navigation starts, with
// no `beforeunload` on iOS (or for a navigation to another site), and then
// refuses every request the page makes — the host probe included, so the
// page leaving reads as no answer (measured in Playwright WebKit; equin.ai/,
// iOS Chrome, 2026-12-02: report-1794609421-fk1a49). The plugin loader asks
// the same question itself (web-sdk's `loadAcrossReachLoss`). Compensates for:
// `import()` has 190+ bare call sites in page code, so no single caller can
// ask it (task-1796017489-x1ctl3: route every page import through one loader).

/**
 * The messages browsers give a fetch that got no answer. A closed, browser-owned
 * set: a bare one is the only shape a raw (non-endpoint) fetch's failure has.
 */
const NO_ANSWER_MESSAGES: readonly RegExp[] = [
  /^Failed to fetch\b/, // Chromium
  /^NetworkError when attempting to fetch resource\.?$/, // Firefox
  /^Load failed$/, // Safari
  /^The network connection was lost\.?$/, // Safari
  /^The Internet connection appears to be offline\.?$/, // Safari
];

/**
 * Whether `err` is a fetch that got no HTTP answer at all — or an import whose
 * module the browser never got (see above). A page fetch's rejection names its
 * request (`FetchRequestError`, the request guard's): the browser's own words
 * are its `browserMessage`.
 */
export function isFetchNoAnswer(err: unknown): err is TypeError {
  if (moduleLoadFailureOf(err) === "fetch") return true;
  if (err instanceof EndpointNetworkError) return true;
  if (!(err instanceof TypeError)) return false;
  const words =
    err instanceof FetchRequestError ? err.browserMessage : err.message;
  return NO_ANSWER_MESSAGES.some((re) => re.test(words));
}

/**
 * Files a caught crash — unless it is a fetch with no answer on a page whose
 * host does not answer either (the visitor's network, not the page: warned to
 * the console instead). Every other error is filed at once, untouched.
 */
export async function fileUnlessOffline(
  err: unknown,
  file: () => void,
  reach: () => Promise<HostReach>,
): Promise<void> {
  if (!isFetchNoAnswer(err)) {
    file();
    return;
  }
  const r = await reach();
  if (r.kind === "answered") {
    file();
    return;
  }
  console.warn(
    `[reports] not filed — a request got no answer while this page's host did not answer either (the visitor's network, or the page navigating away): ${err.message}`,
  );
}
