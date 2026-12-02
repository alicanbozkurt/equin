import { describe, expect, it } from "bun:test";
import { FAB_SIZE, restingPoint } from "./place";

const vp = { w: 390, h: 844 };

describe("restingPoint", () => {
  it("rests at its own place with nothing standing on the bottom edge", () => {
    expect(restingPoint({ side: "right", top: 700 }, vp, 0).top).toBe(700);
  });

  it("rests above a surface standing under it", () => {
    // A sheet at peek covering the bottom 160px.
    const { top } = restingPoint({ side: "left", top: 760 }, vp, 160);
    expect(top + FAB_SIZE).toBeLessThanOrEqual(vp.h - 160);
    expect(top).toBe(vp.h - 160 - 12 - FAB_SIZE);
  });

  it("does not move when it already rests above the surface", () => {
    expect(restingPoint({ side: "right", top: 200 }, vp, 400).top).toBe(200);
  });

  it("keeps its own place when no room is left above the surface", () => {
    // A sheet at full: almost the whole screen.
    expect(restingPoint({ side: "right", top: 700 }, vp, 800).top).toBe(700);
  });
});

describe("restingPoint lifted", () => {
  it("says when it was lifted above a surface", () => {
    expect(restingPoint({ side: "right", top: 760 }, vp, 420).lifted).toBe(
      true,
    );
    expect(restingPoint({ side: "right", top: 200 }, vp, 420).lifted).toBe(
      false,
    );
    expect(restingPoint({ side: "right", top: 760 }, vp, 0).lifted).toBe(false);
  });
});
