import { describe, expect, test } from "bun:test";
import {
  assertCpuLoadBounds,
  MAX_CPU_LOAD_MS,
  spinnerSource,
} from "./cpu-load";

describe("assertCpuLoadBounds", () => {
  test("allows up to two spinners per core within the time bound", () => {
    expect(() =>
      assertCpuLoadBounds({ spinners: 36, maxMs: 60_000 }, 18),
    ).not.toThrow();
  });
  test("refuses more than two per core (the incident's 54 on 18 cores)", () => {
    expect(() =>
      assertCpuLoadBounds({ spinners: 54, maxMs: 60_000 }, 18),
    ).toThrow(/1\.\.36/);
  });
  test("refuses zero, fractional and unbounded loads", () => {
    expect(() => assertCpuLoadBounds({ spinners: 0, maxMs: 1 }, 18)).toThrow();
    expect(() =>
      assertCpuLoadBounds({ spinners: 1.5, maxMs: 1 }, 18),
    ).toThrow();
    expect(() =>
      assertCpuLoadBounds({ spinners: 1, maxMs: MAX_CPU_LOAD_MS + 1 }, 18),
    ).toThrow();
    expect(() =>
      assertCpuLoadBounds({ spinners: 1, maxMs: Infinity }, 18),
    ).toThrow();
  });
});

describe("spinnerSource", () => {
  test("watches its parent and its deadline", () => {
    const src = spinnerSource(4242, 5000);
    expect(src).toContain("const parent = 4242;");
    expect(src).toContain("process.ppid !== parent");
    expect(src).toContain("Date.now() + 5000");
  });
});
