import { describe, expect, it } from "bun:test";
import { settleIndex } from "./settle";

describe("settleIndex", () => {
  const rests = [100, 400, 700];

  it("settles a slow release at the nearest rest", () => {
    expect(settleIndex(rests, 380, 0)).toBe(1);
    expect(settleIndex(rests, 560, 0)).toBe(2);
  });

  it("carries a flick past the nearest rest", () => {
    // Near the middle rest, thrown down fast: the bottom one.
    expect(settleIndex(rests, 420, 1.5)).toBe(2);
    // Thrown up fast: the top one.
    expect(settleIndex(rests, 420, -1.5)).toBe(0);
  });

  it("refuses nowhere to settle", () => {
    expect(() => settleIndex([], 0, 0)).toThrow();
  });
});
