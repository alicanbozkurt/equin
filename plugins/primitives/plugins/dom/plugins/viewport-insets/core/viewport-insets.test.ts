import { describe, expect, test } from "bun:test";
import { keyboardInsetOf } from "./viewport-insets";

const at = (visualHeight: number, offsetTop = 0, scale = 1) =>
  keyboardInsetOf({ layoutHeight: 844, visualHeight, offsetTop, scale });

describe("keyboardInsetOf", () => {
  test("no keyboard: the visual viewport fills the layout one", () => {
    expect(at(844)).toBe(0);
  });

  test("the keyboard is what the visual viewport lost", () => {
    expect(at(508)).toBe(336);
  });

  test("panned to the focused field, the frame ends at the visible bottom", () => {
    // iOS scrolled the visible band 120px down: the keyboard's top edge is
    // at layout y 628, 216px above the layout viewport's bottom.
    expect(at(508, 120)).toBe(216);
  });

  test("pinch zoom alone is not a keyboard", () => {
    expect(at(422, 0, 2)).toBe(0);
    expect(at(422, 300, 2)).toBe(0);
  });

  test("a sub-pixel or rounding gap is not a keyboard", () => {
    expect(at(842.6)).toBe(0);
    expect(at(421.3, 0, 2)).toBe(0);
  });

  test("a visual viewport taller than the layout one covers nothing", () => {
    expect(
      keyboardInsetOf({
        layoutHeight: 760,
        visualHeight: 844,
        offsetTop: 0,
        scale: 1,
      }),
    ).toBe(0);
  });

  test("a resized layout viewport (resizes-content) leaves no inset", () => {
    expect(
      keyboardInsetOf({
        layoutHeight: 508,
        visualHeight: 508,
        offsetTop: 0,
        scale: 1,
      }),
    ).toBe(0);
  });
});
