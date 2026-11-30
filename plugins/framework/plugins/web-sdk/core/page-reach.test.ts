import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import {
  isCancelledByNavigation,
  loadAcrossReachLoss,
  pageReachRetries,
} from "./page-reach";

// A page realm, as far as page-reach reads one: a window and a document that
// dispatch events, a visible document, an online navigator.
const g = globalThis as Record<string, unknown>;
const saved = { window: g.window, document: g.document };
const onLine = Object.getOwnPropertyDescriptor(navigator, "onLine");
const win = new EventTarget();
const doc = Object.assign(new EventTarget(), { visibilityState: "visible" });

beforeAll(() => {
  g.window = win;
  g.document = doc;
  Object.defineProperty(navigator, "onLine", {
    value: true,
    configurable: true,
  });
});
afterAll(() => {
  g.window = saved.window;
  g.document = saved.document;
  if (onLine) Object.defineProperty(navigator, "onLine", onLine);
  else delete (navigator as { onLine?: boolean }).onLine;
});

/** Firefox's rejection of an import a navigation cancelled. */
const cancelled = () =>
  new TypeError("error loading dynamically imported module: https://x/a.js");

describe("loadAcrossReachLoss", () => {
  // Firefox cancels every import in flight as a navigation starts, right
  // after `beforeunload` and before `pagehide`, the page still visible
  // (measured in Playwright Firefox). A navigation that stays (a download
  // link) leaves the page here, so it loads the chunk again.
  test("an import cancelled after beforeunload is loaded again", async () => {
    const before = pageReachRetries();
    let calls = 0;
    const value = await loadAcrossReachLoss(() => {
      calls++;
      if (calls === 1) {
        win.dispatchEvent(new Event("beforeunload"));
        return Promise.reject(cancelled());
      }
      return Promise.resolve("module");
    });
    expect(value).toBe("module");
    expect(calls).toBe(2);
    expect(pageReachRetries()).toBe(before + 1);
  });

  test("a fetch failure while the page kept its reach throws", () => {
    expect(
      loadAcrossReachLoss(() => Promise.reject(cancelled())),
    ).rejects.toThrow("error loading dynamically imported module");
  });

  test("a link failure after beforeunload still throws", () => {
    expect(
      loadAcrossReachLoss(() => {
        win.dispatchEvent(new Event("beforeunload"));
        return Promise.reject(
          new SyntaxError(
            "The requested module 'https://x/a.js' does not provide an export named 'b'",
          ),
        );
      }),
    ).rejects.toThrow("does not provide an export named");
  });
});

describe("isCancelledByNavigation", () => {
  test("a module fetch failure is a cancel from beforeunload until the visitor acts again", () => {
    win.dispatchEvent(new Event("pointerdown"));
    expect(isCancelledByNavigation(cancelled())).toBe(false);
    win.dispatchEvent(new Event("beforeunload"));
    expect(isCancelledByNavigation(cancelled())).toBe(true);
    // Not a fetch failure: still a crash.
    expect(isCancelledByNavigation(new Error("boom"))).toBe(false);
    // The navigation did not take the page away (a download link).
    win.dispatchEvent(new Event("pointerdown"));
    expect(isCancelledByNavigation(cancelled())).toBe(false);
    // A click while the next page loads, then the page leaves after all.
    win.dispatchEvent(new Event("beforeunload"));
    win.dispatchEvent(new Event("pointerdown"));
    win.dispatchEvent(new Event("pagehide"));
    expect(isCancelledByNavigation(cancelled())).toBe(true);
    // Shown again from the back/forward cache.
    win.dispatchEvent(new Event("pageshow"));
    expect(isCancelledByNavigation(cancelled())).toBe(false);
  });
});
