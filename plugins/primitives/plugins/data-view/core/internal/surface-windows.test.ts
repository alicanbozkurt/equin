import { describe, expect, test } from "bun:test";
import { windowsSurface } from "./surface-windows";

/** A section of `n` drawn entries, its count `count` (default: `n`). */
const section = (n: number, count = n, depth?: number) => ({
  count: { kind: "exact" as const, n: count },
  entries: Array.from({ length: n }),
  ...(depth === undefined ? {} : { nesting: { depth } }),
});

describe("windowsSurface", () => {
  test("counts every section, not one section", () => {
    // The Sonata library: four source sections, none past the threshold.
    expect(
      windowsSurface([section(14), section(37), section(3), section(11)], 60),
    ).toBe(true);
  });

  test("a surface at the threshold mounts whole", () => {
    expect(windowsSurface([section(30), section(30)], 60)).toBe(false);
    expect(windowsSurface([section(60)], 60)).toBe(false);
  });

  test("a section's count stands for rows not loaded yet", () => {
    // The first section's rows landed; the others' counts are known.
    expect(
      windowsSurface([section(14), section(0, 37), section(0, 14)], 60),
    ).toBe(true);
  });

  test("more drawn entries than the count win", () => {
    expect(windowsSurface([section(61, 10)], 60)).toBe(true);
  });

  test("a nested section's count is in its root's", () => {
    expect(windowsSurface([section(10, 50), section(40, 40, 1)], 60)).toBe(
      false,
    );
  });

  test("no sections, no window", () => {
    expect(windowsSurface([], 60)).toBe(false);
  });
});
