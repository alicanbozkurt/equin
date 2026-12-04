import { describe, expect, it } from "bun:test";
import { keepInside } from "./rect";

const FRAME = { width: 1400, height: 900 };

describe("keepInside", () => {
  it("leaves a box already inside the inset frame alone", () => {
    const r = { x: 100, y: 50, width: 40, height: 30 };
    expect(keepInside(r, FRAME, 2)).toEqual(r);
  });

  it("pulls an edge past the frame back to its inset edge", () => {
    // The action bar's target at y=5, grown by 6: its box starts above the window.
    expect(
      keepInside({ x: 1346, y: -1, width: 48, height: 48 }, FRAME, 2),
    ).toEqual({ x: 1346, y: 2, width: 48, height: 45 });
    expect(
      keepInside({ x: 1380, y: 880, width: 30, height: 30 }, FRAME, 2),
    ).toEqual({ x: 1380, y: 880, width: 18, height: 18 });
  });

  it("collapses a box wholly outside the frame to no size on that edge", () => {
    expect(
      keepInside({ x: -50, y: 10, width: 20, height: 10 }, FRAME, 2),
    ).toEqual({ x: 2, y: 10, width: 0, height: 10 });
  });
});
