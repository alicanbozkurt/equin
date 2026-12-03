// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { isForeignRealmRejection } from "../internal/foreign-rejection";

const report = vi.fn((_body: unknown) => Promise.resolve(null));
vi.mock("@plugins/reports/web", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  report,
}));

const { CrashCollector } = await import("../components/crash-collector");

/** An `unhandledrejection` event as the browser dispatches it on this window. */
// The verdict reads only which realm `promise` is of, so it is a promise that
// never settles: no real rejection is left unhandled by the test.
function rejection(promise: Promise<unknown>, reason: unknown) {
  const e = new Event("unhandledrejection") as PromiseRejectionEvent;
  Object.defineProperties(e, {
    promise: { value: promise },
    reason: { value: reason },
  });
  return e;
}

/** A promise of another realm: what WebKit hands the page from an extension's isolated world. */
function foreignRealmPromise(): Promise<unknown> {
  const frame = document.createElement("iframe");
  document.body.appendChild(frame);
  const OtherPromise = (
    frame.contentWindow as unknown as { Promise: PromiseConstructor }
  ).Promise;
  expect(OtherPromise).not.toBe(Promise);
  return new OtherPromise(() => undefined);
}

/** A promise of this page's realm. */
const pending = (): Promise<unknown> => new Promise(() => undefined);

const DARK_READER = "Unable to load image data:image/svg+xml;base64,PHN2Zz4=";

describe("isForeignRealmRejection", () => {
  it("tells another realm's promise from this page's", () => {
    expect(
      isForeignRealmRejection(rejection(foreignRealmPromise(), DARK_READER)),
    ).toBe(true);
    expect(isForeignRealmRejection(rejection(pending(), "x"))).toBe(false);
    // An async function's promise is this realm's too.
    const own = (async () => {
      await pending();
    })();
    expect(isForeignRealmRejection(rejection(own, new Error("ours")))).toBe(
      false,
    );
    // A subclass of the page's Promise is the page's.
    class Tracked<T> extends Promise<T> {}
    expect(
      isForeignRealmRejection(rejection(new Tracked(() => undefined), "x")),
    ).toBe(false);
  });

  it("is not fooled by a script that replaces window.Promise", () => {
    const Builtin = window.Promise;
    const frame = document.createElement("iframe");
    document.body.appendChild(frame);
    window.Promise = (
      frame.contentWindow as unknown as { Promise: PromiseConstructor }
    ).Promise;
    try {
      // The page's own rejections come from async functions and built-ins,
      // whose promises are the realm's built-in, whatever the global names.
      const own = (async () => {
        await pending();
      })();
      expect(isForeignRealmRejection(rejection(own, "x"))).toBe(false);
    } finally {
      window.Promise = Builtin;
    }
  });
});

describe("CrashCollector", () => {
  afterEach(() => {
    cleanup();
    report.mockClear();
    document.querySelectorAll("iframe").forEach((f) => f.remove());
  });

  it("files another world's rejection as not our code", async () => {
    render(<CrashCollector />);
    window.dispatchEvent(rejection(foreignRealmPromise(), DARK_READER));
    await vi.waitFor(() => expect(report).toHaveBeenCalledTimes(1));
    expect(report.mock.calls[0]![0]).toMatchObject({
      kind: "crash",
      source: "browser-rejection",
      message: DARK_READER,
      data: { errorType: null, stack: null, codeOrigin: "foreign" },
    });
  });

  it("leaves the page's own stackless rejection unjudged", async () => {
    render(<CrashCollector />);
    window.dispatchEvent(rejection(pending(), "boom"));
    await vi.waitFor(() => expect(report).toHaveBeenCalledTimes(1));
    expect(report.mock.calls[0]![0]).toMatchObject({
      data: { errorType: null, stack: null },
    });
    expect(
      (report.mock.calls[0]![0] as { data: object }).data,
    ).not.toHaveProperty("codeOrigin");
  });

  it("still judges the page's own Error by its stack", async () => {
    render(<CrashCollector />);
    const err = new TypeError("x is undefined");
    window.dispatchEvent(rejection(pending(), err));
    await vi.waitFor(() => expect(report).toHaveBeenCalledTimes(1));
    const body = report.mock.calls[0]![0] as {
      data: { errorType: string; codeOrigin: string };
    };
    expect(body.data.errorType).toBe("TypeError");
    expect(body.data.codeOrigin).not.toBe("foreign");
  });
});
