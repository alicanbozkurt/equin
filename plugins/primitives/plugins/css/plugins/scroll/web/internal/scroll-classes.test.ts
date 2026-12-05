import { describe, expect, test } from "bun:test";
import { scrollClasses } from "./scroll";

const base = { fill: false, hideScrollbar: false, isolate: false };

describe("scrollClasses", () => {
  test("y axis clamps the horizontal axis to hidden", () => {
    expect(scrollClasses({ ...base, axis: "y" })).toBe(
      "overflow-y-auto overflow-x-hidden data-scroll-x-path:overflow-x-auto data-scroll-x-path:[container-type:inline-size] part-reset bleed-stop",
    );
  });

  test("x axis clamps the vertical axis to hidden", () => {
    expect(scrollClasses({ ...base, axis: "x" })).toBe(
      "overflow-x-auto overflow-y-hidden part-reset bleed-stop",
    );
  });

  test("a bleeding scroller does not end the bleed region; every other one does", () => {
    expect(scrollClasses({ ...base, axis: "x", bleed: true })).toBe(
      "overflow-x-auto overflow-y-hidden part-reset",
    );
    expect(scrollClasses({ ...base, axis: "y", bleed: true })).toContain(
      "part-reset",
    );
    expect(scrollClasses({ ...base, axis: "y", bleed: true })).not.toContain(
      "bleed-stop",
    );
    expect(scrollClasses({ ...base, axis: "both", bleed: true })).toContain(
      "bleed-stop",
    );
  });

  test("both opens both axes", () => {
    expect(scrollClasses({ ...base, axis: "both" })).toBe(
      "overflow-auto part-reset bleed-stop",
    );
  });

  test("fill on y/both emits min-h-0 flex-1", () => {
    expect(scrollClasses({ ...base, axis: "y", fill: true })).toBe(
      "overflow-y-auto overflow-x-hidden data-scroll-x-path:overflow-x-auto data-scroll-x-path:[container-type:inline-size] part-reset bleed-stop min-h-0 flex-1",
    );
    expect(scrollClasses({ ...base, axis: "both", fill: true })).toBe(
      "overflow-auto part-reset bleed-stop min-h-0 flex-1",
    );
  });

  test("fill on x emits min-w-0 flex-1 instead", () => {
    expect(scrollClasses({ ...base, axis: "x", fill: true })).toBe(
      "overflow-x-auto overflow-y-hidden part-reset bleed-stop min-w-0 flex-1",
    );
  });

  test("hideScrollbar and isolate append their flags", () => {
    expect(
      scrollClasses({
        axis: "y",
        fill: false,
        hideScrollbar: true,
        isolate: true,
      }),
    ).toBe(
      "overflow-y-auto overflow-x-hidden data-scroll-x-path:overflow-x-auto data-scroll-x-path:[container-type:inline-size] part-reset bleed-stop hide-scrollbar isolate",
    );
  });
});
