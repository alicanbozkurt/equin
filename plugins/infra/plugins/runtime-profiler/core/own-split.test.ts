import { describe, expect, test } from "bun:test";
import { fitOwnSplit, ownSplitTotal, type OwnSplit } from "./own-split";

const split: OwnSplit = {
  cpuMs: 1000,
  stalledMs: 3000,
  sharedMs: 2000,
  awaitedMs: { db: 20_000, io: 5000 },
};

describe("fitOwnSplit", () => {
  test("a split within its own time is returned as is", () => {
    expect(fitOwnSplit(split, 29_000)).toBe(split);
    expect(fitOwnSplit(split, 40_000)).toBe(split);
  });

  test("awaited work is trimmed first, proportionally across its kinds", () => {
    const fitted = fitOwnSplit(split, 19_000);
    expect(ownSplitTotal(fitted)).toBe(19_000);
    expect(fitted.cpuMs).toBe(1000);
    expect(fitted.stalledMs).toBe(3000);
    expect(fitted.awaitedMs).toEqual({ db: 12_000, io: 3000 });
  });

  test("then stalled time, then CPU; shared never exceeds what stays on the thread", () => {
    const fitted = fitOwnSplit(split, 2500);
    expect(fitted).toEqual({
      cpuMs: 1000,
      stalledMs: 1500,
      sharedMs: 2000,
      awaitedMs: {},
    });
    expect(fitOwnSplit(split, 600)).toEqual({
      cpuMs: 600,
      stalledMs: 0,
      sharedMs: 600,
      awaitedMs: {},
    });
    expect(ownSplitTotal(fitOwnSplit(split, 0))).toBe(0);
  });
});
