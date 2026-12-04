import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * A read that re-queues itself through every pass of a phase throws after 50
 * passes — and the error names what the looping reads are about, so a report
 * from a visitor's minified build says which measure loops
 * (report-1796387248-81y2tz named nothing past the drain itself).
 *
 * jsdom runs reads at once (no layout to wait for), so the module is loaded
 * here as a browser would: a user agent without "jsdom", and a stand-in
 * ResizeObserver whose root delivery the test fires.
 */
async function loadAsBrowser(): Promise<{
  afterLayout: typeof import("../internal/after-layout").afterLayout;
  deliverRoot: () => void;
}> {
  vi.resetModules();
  vi.stubGlobal("navigator", { userAgent: "Mozilla/5.0 Chrome/158" });
  vi.stubGlobal("requestAnimationFrame", () => 1);
  vi.stubGlobal("cancelAnimationFrame", () => {});
  const callbacks: ResizeObserverCallback[] = [];
  class StandIn {
    constructor(cb: ResizeObserverCallback) {
      callbacks.push(cb);
    }
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  }
  vi.stubGlobal("ResizeObserver", StandIn);
  const mod = await import("../internal/after-layout");
  return {
    afterLayout: mod.afterLayout,
    deliverRoot: () => {
      const entry = {
        target: document.documentElement,
      } as unknown as ResizeObserverEntry;
      for (const cb of callbacks) cb([entry], {} as ResizeObserver);
    },
  };
}

describe("afterLayout's loop error", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    document.body.innerHTML = "";
  });

  it("names the element a self-re-queueing read is about", async () => {
    const { afterLayout, deliverRoot } = await loadAsBrowser();
    document.body.innerHTML =
      '<div data-source="plugins/x/web/row-actions.tsx:480"></div>';
    const el = document.body.firstElementChild!;
    const loop = (): void => {
      afterLayout(loop, () => el);
    };
    afterLayout(loop, () => el);
    expect(deliverRoot).toThrow(
      /after 50 passes.*queued at: row-actions\.tsx:480$/,
    );
  });

  it("names where a read with no subject was queued", async () => {
    const { afterLayout, deliverRoot } = await loadAsBrowser();
    function queueTheLoop(): void {
      afterLayout(queueTheLoop);
    }
    queueTheLoop();
    expect(deliverRoot).toThrow(
      /queued at: .*queueTheLoop.*\(loop-names-reads\.test\.ts:\d+:\d+\)$/,
    );
  });

  it("stays quiet about a phase that settles", async () => {
    const { afterLayout, deliverRoot } = await loadAsBrowser();
    let left = 5;
    const settles = (): void => {
      if (--left > 0) afterLayout(settles);
    };
    afterLayout(settles);
    expect(deliverRoot).not.toThrow();
    expect(left).toBe(0);
  });
});
