import { describe, expect, test } from "bun:test";
import {
  DRIVER_SCRIPT_EVENT,
  driverScriptOf,
  wrapDriverScript,
  type DriverScriptEvent,
} from "./driver-script";

/** Evaluate a wrapped script against a stand-in `document` that records its events. */
async function runWrapped(
  body: string,
  maxMs = 30_000,
): Promise<{
  result: unknown;
  error: unknown;
  seen: DriverScriptEvent[];
}> {
  const seen: DriverScriptEvent[] = [];
  const document = {
    dispatchEvent(ev: Event) {
      const d = driverScriptOf(ev);
      if (d) seen.push(d);
      return true;
    },
  };
  class CustomEvent<T> extends Event {
    readonly detail: T;
    constructor(type: string, init: { detail: T }) {
      super(type);
      this.detail = init.detail;
    }
  }
  const evaluate = new Function(
    "document",
    "CustomEvent",
    `return ${wrapDriverScript(body, "browser_javascript", maxMs)};`,
  ) as (d: typeof document, c: typeof CustomEvent) => Promise<unknown>;
  try {
    return { result: await evaluate(document, CustomEvent), error: null, seen };
  } catch (error) {
    return { result: undefined, error, seen };
  }
}

describe("wrapDriverScript", () => {
  test("announces the script before it runs and once it returns, with its result", async () => {
    const { result, seen } = await runWrapped(
      "await null; return 42 // trailing comment",
    );
    expect(result).toBe(42);
    expect(seen.map((e) => e.phase)).toEqual(["begin", "end"]);
    expect(seen[0]?.id).toBe(seen[1]?.id ?? "");
    expect(seen[0]?.what).toBe("browser_javascript");
  });

  test("still ends when the script throws, and the error reaches the driver", async () => {
    const { error, seen } = await runWrapped("throw new Error('boom')");
    expect((error as Error).message).toBe("boom");
    expect(seen.map((e) => e.phase)).toEqual(["begin", "end"]);
  });

  test("a script that never settles still ends at the bound", async () => {
    const seen: DriverScriptEvent[] = [];
    const document = {
      dispatchEvent(ev: Event) {
        const d = driverScriptOf(ev);
        if (d) seen.push(d);
        return true;
      },
    };
    class CustomEvent<T> extends Event {
      readonly detail: T;
      constructor(type: string, init: { detail: T }) {
        super(type);
        this.detail = init.detail;
      }
    }
    const evaluate = new Function(
      "document",
      "CustomEvent",
      `return ${wrapDriverScript("await new Promise(() => {})", "browser_javascript", 20)};`,
    ) as (d: typeof document, c: typeof CustomEvent) => Promise<unknown>;
    void evaluate(document, CustomEvent);
    await new Promise((r) => setTimeout(r, 60));
    expect(seen.map((e) => e.phase)).toEqual(["begin", "end"]);
  });

  test("any other event is not a driver script; a malformed one throws", () => {
    expect(driverScriptOf(new Event("click"))).toBeNull();
    const bad = Object.assign(new Event(DRIVER_SCRIPT_EVENT), {
      detail: { phase: "x" },
    });
    expect(() => driverScriptOf(bad)).toThrow(/malformed/);
  });
});
