import { describe, expect, test } from "bun:test";
import { fitCount } from "./fit-count";

const base = { gap: 4, moreWidth: 20 };

describe("fitCount", () => {
  test("every item when they all fit", () => {
    expect(fitCount({ ...base, widths: [50, 50], total: 2, budget: 104 })).toBe(
      2,
    );
  });
  test("the longest run that fits beside the count", () => {
    // 50+4+50 = 104, +4+20 = 128 > 120 → one; 50+4+20 = 74 ≤ 120.
    expect(
      fitCount({ ...base, widths: [50, 50, 50], total: 3, budget: 120 }),
    ).toBe(1);
    expect(
      fitCount({ ...base, widths: [50, 50, 50], total: 3, budget: 128 }),
    ).toBe(2);
  });
  test("the count shows for unrendered items even when the rendered fit", () => {
    expect(fitCount({ ...base, widths: [50, 50], total: 5, budget: 104 })).toBe(
      1,
    );
    expect(fitCount({ ...base, widths: [50, 50], total: 5, budget: 128 })).toBe(
      2,
    );
  });
  test("at least the first item", () => {
    expect(
      fitCount({ ...base, widths: [500, 50], total: 2, budget: 100 }),
    ).toBe(1);
  });
  test("nothing to show", () => {
    expect(fitCount({ ...base, widths: [], total: 0, budget: 100 })).toBe(0);
  });
});
