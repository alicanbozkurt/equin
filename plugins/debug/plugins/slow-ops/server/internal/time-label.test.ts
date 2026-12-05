import { describe, expect, test } from "bun:test";
import type { SlowOpReportPayload } from "../../core";
import { ownSplitLabel, timeLabel } from "./time-label";

function payload(over: Partial<SlowOpReportPayload>): SlowOpReportPayload {
  return {
    operationKind: "bg",
    operation: "conversations:status-reconcile",
    durationMs: 32_225,
    thresholdMs: 2000,
    ...over,
  };
}

describe("ownSplitLabel", () => {
  test("names the on-thread half's CPU and stalls, then each awaited kind, largest first", () => {
    expect(
      ownSplitLabel({
        cpuMs: 1000,
        stalledMs: 3000,
        sharedMs: 2000,
        awaitedMs: { io: 72, db: 23_000 },
      }),
    ).toBe(
      "1000ms CPU + 3000ms stalled off-CPU + 23000ms awaiting DB + 72ms awaiting I/O (2000ms of the CPU and stalls also credited to other ops)",
    );
  });

  test("an op that was all database still names its CPU", () => {
    expect(
      ownSplitLabel({
        cpuMs: 0,
        stalledMs: 0,
        sharedMs: 0,
        awaitedMs: { db: 2400 },
      }),
    ).toBe("0ms CPU + 2400ms awaiting DB");
  });
});

describe("timeLabel", () => {
  const ownSplit = {
    cpuMs: 1000,
    stalledMs: 3000,
    sharedMs: 0,
    awaitedMs: { db: 23_072 },
  };

  test("leads with the split, the unattributed wait after it", () => {
    expect(
      timeLabel(
        payload({
          ownMs: 27_072,
          ownSplit,
          waits: { "unattributed wait": 2295 },
        }),
      ),
    ).toBe(
      "≤27072ms own = 1000ms CPU + 3000ms stalled off-CPU + 23072ms awaiting DB, ≥2295ms unattributed wait, of 32225ms",
    );
  });

  test("own of wall, and own alone when nothing was excluded", () => {
    expect(timeLabel(payload({ ownMs: 27_072, ownSplit }))).toBe(
      "27072ms own = 1000ms CPU + 3000ms stalled off-CPU + 23072ms awaiting DB of 32225ms",
    );
    expect(
      timeLabel(payload({ durationMs: 27_072, ownMs: 27_072, ownSplit })),
    ).toBe(
      "27072ms own = 1000ms CPU + 3000ms stalled off-CPU + 23072ms awaiting DB",
    );
  });

  test("a report without a split reads as before", () => {
    expect(timeLabel(payload({ ownMs: 1502, durationMs: 2500 }))).toBe(
      "1502ms own of 2500ms",
    );
    expect(timeLabel(payload({ durationMs: 2500 }))).toBe("2500ms");
  });
});
