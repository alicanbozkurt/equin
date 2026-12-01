import { describe, expect, test } from "bun:test";
import {
  assertCpuLoadBounds,
  cpuLoadCap,
  MAX_CPU_LOAD_MS,
  spinnerSource,
} from "./cpu-load";

describe("assertCpuLoadBounds", () => {
  test("allows a third of the cores split over the e2e pool's runs", () => {
    expect(() =>
      assertCpuLoadBounds({ spinners: 3, maxMs: 60_000 }, 18),
    ).not.toThrow();
    expect(cpuLoadCap(18)).toBe(3);
    // Never zero: a small host still gets one spinner.
    expect(cpuLoadCap(4)).toBe(1);
  });
  test("refuses more (the incident's 54 on 18 cores, and 4)", () => {
    expect(() =>
      assertCpuLoadBounds({ spinners: 54, maxMs: 60_000 }, 18),
    ).toThrow(/at most 3/);
    expect(() =>
      assertCpuLoadBounds({ spinners: 4, maxMs: 60_000 }, 18),
    ).toThrow(/at most 3/);
  });
  test("counts the loads this process already runs", () => {
    expect(() =>
      assertCpuLoadBounds({ spinners: 1, maxMs: 60_000 }, 18, 2),
    ).not.toThrow();
    expect(() =>
      assertCpuLoadBounds({ spinners: 2, maxMs: 60_000 }, 18, 2),
    ).toThrow(/2 already spinning/);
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
