import { describe, expect, test } from "bun:test";
import { stickyStackTop } from "./sticky-stack";

const keys = ["a", "b", "c"];
const heights = new Map([
  ["a", 28],
  ["b", 30],
  ["c", 28],
]);

describe("stickyStackTop", () => {
  test("siblings swap: every root item pins at the base, never below the ones before it", () => {
    for (const itemKey of keys)
      expect(stickyStackTop({ keys, heights, itemKey, base: "4px" })).toBe(
        "4px",
      );
  });

  test("a nested item pins below its ancestor chain only", () => {
    expect(
      stickyStackTop({
        keys,
        heights,
        itemKey: "c",
        base: "0px",
        ancestors: ["a"],
      }),
    ).toBe("calc(0px + 28px)");
    expect(
      stickyStackTop({
        keys,
        heights,
        itemKey: "c",
        base: "0px",
        ancestors: ["a", "b"],
      }),
    ).toBe("calc(0px + 58px)");
  });

  test("the base can be any CSS length expression", () => {
    expect(
      stickyStackTop({
        keys,
        heights,
        itemKey: "c",
        base: "var(--dv-header-offset, 0px)",
        ancestors: ["a", "b"],
      }),
    ).toBe("calc(var(--dv-header-offset, 0px) + 58px)");
  });

  test("an unmeasured ancestor contributes 0 until its measure lands", () => {
    expect(
      stickyStackTop({
        keys,
        heights: new Map([["b", 30]]),
        itemKey: "c",
        base: "0px",
        ancestors: ["a", "b"],
      }),
    ).toBe("calc(0px + 30px)");
  });

  test("an itemKey absent from `keys` is a wiring bug and throws", () => {
    expect(() =>
      stickyStackTop({ keys, heights, itemKey: "nope", base: "0px" }),
    ).toThrow(/not present in its <StickyStack/);
  });
});
