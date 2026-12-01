import { describe, expect, it } from "vitest";
import { bootWaitsAt } from "../internal/boot-waits";

const span = (
  id: string,
  startMs: number,
  durationMs: number,
  phase: "scripts" | "boot-tasks" | "resources" = "boot-tasks",
) => ({ id, label: id, phase, startMs, durationMs });

describe("bootWaitsAt", () => {
  // The panel load of report-1796083685-zjz8y7, reduced.
  const files = [
    { startTime: 15, responseEnd: 1095, transferSize: 55_000 },
    { startTime: 17, responseEnd: 8672, transferSize: 120_000 },
    { startTime: 9123, responseEnd: 9140, transferSize: 48_000 },
  ];
  const spans = [
    span("module-eval", 9100, 0, "scripts"),
    span("Boot snapshot fetch", 31, 9297),
    span("res:tasks", 31, 9297, "resources"),
    span("runBootTasks", 9321, 23),
  ];

  it("names the page code and the boot steps open at the budget", () => {
    expect(bootWaitsAt(spans, files, 5000, 9500)).toEqual([
      "boot: page code — 2 files, 171 KB over the wire, last ended at 8.7 s; code ran at 9.1 s",
      "boot: Boot snapshot fetch — 0.0 s → 9.3 s",
    ]);
  });

  it("says the code has not run yet, its files cut at now", () => {
    expect(bootWaitsAt([], files.slice(0, 2), 5000, 6000)).toEqual([
      "boot: page code — 2 files, 171 KB over the wire, last ended at 6.0 s; code not run yet",
    ]);
  });

  it("leaves the page code out when it ran before the budget", () => {
    expect(
      bootWaitsAt([span("module-eval", 300, 0, "scripts")], files, 5000, 9000),
    ).toEqual([]);
  });
});
