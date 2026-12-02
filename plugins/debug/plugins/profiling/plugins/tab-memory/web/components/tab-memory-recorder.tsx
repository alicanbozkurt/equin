import { useEffect } from "react";
import {
  EndpointError,
  fetchEndpointOver,
} from "@plugins/infra/plugins/endpoints/web";
import { usePathname } from "@plugins/primitives/plugins/pane/web";
import { pageTransport } from "@plugins/primitives/plugins/networking/plugins/page-transport/web";
import { AUTOMATED_BROWSER } from "@plugins/primitives/plugins/scope/plugins/automation/web";
import {
  submitTabMemorySample,
  TAB_MEMORY_FIRST_SAMPLE_MS,
  TAB_MEMORY_SAMPLE_EVERY_MS,
} from "../../core";
import { takeSample } from "../internal/measure";
import { drainVisits, recordVisit } from "../internal/visits";

// Page-wide telemetry: a page's reading of itself reaches its own server (D3).
const fetchEndpoint = fetchEndpointOver(pageTransport);

async function send(): Promise<void> {
  // Measured outside the try: a bug in the measurement surfaces, never read
  // as a network failure.
  const { visits, restore } = drainVisits();
  const sample = takeSample(visits);
  try {
    await fetchEndpoint(
      submitTabMemorySample,
      {},
      // A failed observability post is not a user-facing error.
      { body: { sample }, report: false },
    );
  } catch (err) {
    // The server is down or restarting (no response, or a 5xx): drop this
    // reading, the next one carries the page's state — all but its visits,
    // which go back in the queue for the next one. A 4xx — the server
    // refusing the sample's shape — is a bug and surfaces, as does anything
    // else.
    const unreachable =
      err instanceof TypeError ||
      (err instanceof EndpointError && err.status >= 500);
    if (!unreachable) throw err;
    restore();
  }
}

/** The user's own top-level page: what samples itself. Read in effects only. */
const recording = (): boolean => window.top === window && !AUTOMATED_BROWSER;

/**
 * Headless (`Core.Root`, one per page): samples the page's own memory once it
 * has settled, then every few minutes for as long as it lives. A timer, not a
 * subscription: a page's memory has no change signal. An embedded document
 * (an iframe of the app) samples nothing — its memory is its host page's
 * renderer's, and the host page lists what it holds. Nor does a page driven
 * by automation (`navigator.webdriver`: the agent browser, an e2e run): it is
 * not the user's Chrome, and the e2e harness measures its own.
 *
 * Between samples it records every route the page enters (with its time),
 * carried by the next sample: a climb that starts between two samples is
 * tied to the route the user opened then.
 */
export function TabMemoryRecorder(): null {
  const pathname = usePathname();
  useEffect(() => {
    if (recording()) recordVisit(pathname, Date.now());
  }, [pathname]);
  useEffect(() => {
    if (!recording()) return;
    let timer = setTimeout(function tick() {
      void send();
      timer = setTimeout(tick, TAB_MEMORY_SAMPLE_EVERY_MS);
    }, TAB_MEMORY_FIRST_SAMPLE_MS);
    return () => clearTimeout(timer);
  }, []);
  return null;
}
