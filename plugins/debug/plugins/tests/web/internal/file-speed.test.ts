import { describe, expect, test } from "bun:test";
import type { TestFileDayRow } from "../../core";
import { fileSpeedSeries } from "./file-speed";

const day = (
  iso: string,
  over: Partial<TestFileDayRow> = {},
): TestFileDayRow => ({
  $columns: {},
  id: `${iso}:a.test.ts`,
  path: "a.test.ts",
  day: new Date(`${iso}T00:00:00Z`),
  runs: 2,
  passed: 2,
  failed: 0,
  minMs: 1000,
  maxMs: 3000,
  sumMs: 4000,
  ...over,
});

describe("fileSpeedSeries", () => {
  test("a continuous UTC-day axis through today; a day without a pass is a gap", () => {
    const s = fileSpeedSeries(
      [
        day("2026-11-30", { minMs: 500, sumMs: 1500, passed: 3, runs: 3 }),
        day("2026-11-28"),
        day("2026-11-29", {
          passed: 0,
          failed: 2,
          minMs: null,
          maxMs: null,
          sumMs: null,
        }),
      ],
      new Date("2026-12-01T10:00:00Z"),
    );
    expect(s.days.map((d) => d.toISOString().slice(0, 10))).toEqual([
      "2026-11-28",
      "2026-11-29",
      "2026-11-30",
      "2026-12-01",
    ]);
    expect(s.fastest).toEqual([1, null, 0.5, null]);
    expect(s.mean).toEqual([2, null, 0.5, null]);
  });

  test("no recorded day: nothing to draw", () => {
    expect(fileSpeedSeries([], new Date()).days).toEqual([]);
  });
});
