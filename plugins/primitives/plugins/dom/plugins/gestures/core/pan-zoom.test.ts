import { describe, expect, it } from "bun:test";
import { createPanZoom, type PanZoomHandlers } from "./pan-zoom";

const p = (
  pointerId: number,
  x: number,
  y: number,
  target: unknown = "img",
) => ({
  pointerId,
  clientX: x,
  clientY: y,
  button: 0,
  target,
});

function recorder() {
  const calls: unknown[][] = [];
  const handlers: PanZoomHandlers = {
    onTap: (t) => calls.push(["tap", t.x, t.y, t.target]),
    onPanStart: () => calls.push(["panStart"]),
    onPan: (dx, dy) => calls.push(["pan", dx, dy]),
    onPanEnd: () => calls.push(["panEnd"]),
    onPinchStart: () => calls.push(["pinchStart"]),
    onPinch: (r, mid) => calls.push(["pinch", r, mid.x, mid.y]),
    onPinchEnd: () => calls.push(["pinchEnd"]),
  };
  return { calls, g: createPanZoom(handlers) };
}

describe("createPanZoom", () => {
  it("reads a press that stays inside the threshold as a tap", () => {
    const { calls, g } = recorder();
    g.down(p(1, 10, 10, "backdrop"));
    g.move(p(1, 12, 11));
    g.up(p(1, 12, 11));
    expect(calls).toEqual([["tap", 12, 11, "backdrop"]]);
  });

  it("never taps on a cancelled press", () => {
    const { calls, g } = recorder();
    g.down(p(1, 10, 10));
    g.cancel(p(1, 10, 10));
    expect(calls).toEqual([]);
  });

  it("ignores a secondary button", () => {
    const { calls, g } = recorder();
    g.down({ ...p(1, 10, 10), button: 2 });
    g.up(p(1, 10, 10));
    expect(calls).toEqual([]);
  });

  it("pans relative to the press once past the threshold", () => {
    const { calls, g } = recorder();
    g.down(p(1, 10, 10));
    g.move(p(1, 30, 10));
    g.move(p(1, 40, 25));
    g.up(p(1, 40, 25));
    expect(calls).toEqual([
      ["panStart"],
      ["pan", 20, 0],
      ["pan", 30, 15],
      ["panEnd"],
    ]);
  });

  it("pinches by the ratio of the fingers' distance, around their midpoint", () => {
    const { calls, g } = recorder();
    g.down(p(1, 100, 100));
    g.down(p(2, 200, 100));
    g.move(p(2, 300, 100));
    expect(calls).toEqual([["pinchStart"], ["pinch", 2, 200, 100]]);
  });

  it("ends a pan when a second finger turns it into a pinch", () => {
    const { calls, g } = recorder();
    g.down(p(1, 100, 100));
    g.move(p(1, 120, 100));
    g.down(p(2, 220, 100));
    expect(calls.map((c) => c[0])).toEqual([
      "panStart",
      "pan",
      "panEnd",
      "pinchStart",
    ]);
  });

  it("does not pan or tap with the finger left after a pinch", () => {
    const { calls, g } = recorder();
    g.down(p(1, 100, 100));
    g.down(p(2, 200, 100));
    g.up(p(2, 200, 100));
    g.move(p(1, 150, 150));
    g.up(p(1, 150, 150));
    expect(calls).toEqual([["pinchStart"], ["pinchEnd"]]);
  });

  it("takes no ratio from two fingers on one spot", () => {
    const { calls, g } = recorder();
    g.down(p(1, 100, 100));
    g.down(p(2, 100, 100));
    g.move(p(2, 150, 100));
    expect(calls).toEqual([["pinchStart"]]);
  });
});
