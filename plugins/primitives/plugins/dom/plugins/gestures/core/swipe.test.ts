import { describe, expect, it } from "bun:test";
import { createSwipeTracker, touchActionAllows } from "./swipe";

const BOX = { left: 0, top: 0, width: 400, height: 800 };
const at = (x: number, y: number, t: number) => ({ x, y, t });

describe("an edge swipe from the left", () => {
  it("ignores a touch that starts away from the edge", () => {
    const s = createSwipeTracker({ edge: "left" });
    expect(s.start(at(100, 300, 0), BOX)).toBe(false);
    expect(s.move(at(300, 300, 50))).toEqual({ kind: "rejected" });
    expect(s.end(at(300, 300, 60))).toEqual({ kind: "none" });
  });

  it("is pending inside the slop, then swipes along the axis", () => {
    const s = createSwipeTracker({ edge: "left" });
    expect(s.start(at(10, 300, 0), BOX)).toBe(true);
    expect(s.move(at(14, 302, 10))).toEqual({
      kind: "pending",
      leaning: true,
    });
    expect(s.move(at(12, 307, 15))).toEqual({
      kind: "pending",
      leaning: false,
    });
    expect(s.move(at(40, 305, 30))).toEqual({ kind: "swiping", offset: 30 });
  });

  it("lets a vertical scroll go", () => {
    const s = createSwipeTracker({ edge: "left" });
    s.start(at(10, 300, 0), BOX);
    expect(s.move(at(14, 340, 30))).toEqual({ kind: "rejected" });
    expect(s.end(at(200, 340, 300))).toEqual({ kind: "none" });
  });

  it("never draws back past its edge", () => {
    const s = createSwipeTracker({ edge: "left" });
    s.start(at(10, 300, 0), BOX);
    s.move(at(40, 300, 30));
    expect(s.move(at(0, 300, 60))).toEqual({ kind: "swiping", offset: 0 });
  });

  it("commits a slow drag past 30% of the width", () => {
    const s = createSwipeTracker({ edge: "left" });
    s.start(at(10, 300, 0), BOX);
    for (let i = 1; i <= 10; i++) s.move(at(10 + i * 14, 300, i * 100));
    expect(s.end(at(150, 300, 1100))).toMatchObject({
      kind: "commit",
      direction: "right",
    });
  });

  it("cancels a slow drag released short", () => {
    const s = createSwipeTracker({ edge: "left" });
    s.start(at(10, 300, 0), BOX);
    for (let i = 1; i <= 5; i++) s.move(at(10 + i * 10, 300, i * 100));
    expect(s.end(at(60, 300, 600))).toMatchObject({ kind: "cancel" });
  });

  it("commits a short fast flick", () => {
    const s = createSwipeTracker({ edge: "left" });
    s.start(at(10, 300, 0), BOX);
    s.move(at(30, 300, 20));
    s.move(at(60, 300, 40));
    expect(s.end(at(80, 300, 60))).toMatchObject({
      kind: "commit",
      direction: "right",
    });
  });

  it("cancels a far swipe flicked back", () => {
    const s = createSwipeTracker({ edge: "left" });
    s.start(at(10, 300, 0), BOX);
    for (let i = 1; i <= 10; i++) s.move(at(10 + i * 25, 300, i * 50));
    s.move(at(230, 300, 520));
    s.move(at(200, 300, 540));
    expect(s.end(at(170, 300, 560))).toMatchObject({ kind: "cancel" });
  });
});

describe("a free swipe", () => {
  it("needs an axis or an edge", () => {
    expect(() => createSwipeTracker({})).toThrow();
  });

  it("goes either way along its axis", () => {
    const s = createSwipeTracker({ axis: "x" });
    s.start(at(300, 300, 0), BOX);
    s.move(at(250, 300, 20));
    s.move(at(200, 300, 40));
    expect(s.end(at(170, 300, 60))).toMatchObject({
      kind: "commit",
      direction: "left",
    });
  });

  it("swipes down on the y axis", () => {
    const s = createSwipeTracker({ axis: "y" });
    s.start(at(200, 100, 0), BOX);
    expect(s.move(at(202, 400, 500))).toEqual({
      kind: "swiping",
      offset: 300,
    });
    expect(s.end(at(202, 400, 600))).toMatchObject({
      kind: "commit",
      direction: "down",
    });
  });
});

describe("touchActionAllows", () => {
  it("auto, manipulation and an empty value allow both axes", () => {
    for (const v of ["auto", "manipulation", ""]) {
      expect(touchActionAllows(v, "x")).toBe(true);
      expect(touchActionAllows(v, "y")).toBe(true);
    }
  });

  it("none and pinch-zoom allow neither", () => {
    for (const v of ["none", "pinch-zoom"]) {
      expect(touchActionAllows(v, "x")).toBe(false);
      expect(touchActionAllows(v, "y")).toBe(false);
    }
  });

  it("a pan token allows its own axis only", () => {
    expect(touchActionAllows("pan-y", "y")).toBe(true);
    expect(touchActionAllows("pan-y", "x")).toBe(false);
    expect(touchActionAllows("pan-left pinch-zoom", "x")).toBe(true);
    expect(touchActionAllows("pan-left pinch-zoom", "y")).toBe(false);
    expect(touchActionAllows("pan-x pan-down", "y")).toBe(true);
    expect(touchActionAllows("pan-x pan-y", "x")).toBe(true);
  });
});

describe("the release", () => {
  it("reports where the finger let go and how fast it went", () => {
    const s = createSwipeTracker({ axis: "y" });
    s.start(at(100, 300, 0), BOX);
    s.move(at(100, 320, 20));
    s.move(at(100, 340, 40));
    const end = s.end(at(100, 360, 60));
    if (end.kind === "none") throw new Error("a swipe");
    expect(end.offset).toBe(60);
    expect(end.velocity).toBeCloseTo(1, 5);
  });
});
