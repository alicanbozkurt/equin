import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useInertialDrag, type InertialDragHandle } from "../index";

// A drag surface's pointer events, as React hands them to the handlers.
const captured = new Set<number>();
const target = {
  setPointerCapture: (id: number) => captured.add(id),
  releasePointerCapture: (id: number) => captured.delete(id),
  hasPointerCapture: (id: number) => captured.has(id),
};

function ev(pointerId: number, y: number, timeStamp: number, buttons = 1) {
  return {
    pointerId,
    clientX: 0,
    clientY: y,
    timeStamp,
    buttons,
    currentTarget: target,
  } as unknown as React.PointerEvent<Element>;
}

let frames: Map<number, FrameRequestCallback>;
let nextFrame: number;
let now: number;

beforeEach(() => {
  captured.clear();
  frames = new Map();
  nextFrame = 1;
  now = 0;
  vi.spyOn(performance, "now").mockImplementation(() => now);
  vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
    const id = nextFrame++;
    frames.set(id, cb);
    return id;
  });
  vi.stubGlobal("cancelAnimationFrame", (id: number) => {
    frames.delete(id);
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** Run every queued frame `n` times, 16 ms apart. */
function runFrames(n: number) {
  for (let i = 0; i < n; i++) {
    now += 16;
    const due = [...frames.entries()];
    frames.clear();
    act(() => {
      for (const [, cb] of due) cb(now);
    });
  }
}

function setup() {
  const scrubbed: number[] = [];
  const settles = { count: 0 };
  const { result } = renderHook(() =>
    useInertialDrag({
      axis: "y",
      unitsPerPixel: 1,
      bounds: [-1e9, 1e9],
      origin: () => 0,
      onScrub: (v) => scrubbed.push(v),
      onSettle: () => settles.count++,
    }),
  );
  const h = (): InertialDragHandle["handlers"] => result.current.handlers;
  return { h, result, scrubbed, settles };
}

/** Pointer `id` flicks down fast and lets go: a fling starts. */
function flick(h: () => InertialDragHandle["handlers"], id: number) {
  act(() => {
    h().onPointerDown!(ev(id, 0, 0));
    h().onPointerMove!(ev(id, 50, 16));
    h().onPointerMove!(ev(id, 100, 32));
    h().onPointerUp!(ev(id, 100, 32, 0));
  });
}

describe("useInertialDrag", () => {
  it("coasts after a flick and settles", () => {
    const { h, result, settles } = setup();
    flick(h, 1);
    expect(result.current.phase).toBe("flinging");
    runFrames(200);
    expect(result.current.phase).toBe("idle");
    expect(settles.count).toBe(1);
  });

  // report-1796176025-ag0p33: a pointerup that did not start the drag (a mouse
  // pressed elsewhere and released over the surface, a second finger lifting)
  // landed in `release` mid-fling and nulled the grab under the running fling.
  it("a stray pointer's release during a fling leaves the fling running", () => {
    const { h, result, settles } = setup();
    flick(h, 1);
    act(() => {
      h().onPointerUp!(ev(2, 300, 40, 0));
    });
    expect(() => runFrames(200)).not.toThrow();
    expect(result.current.phase).toBe("idle");
    expect(settles.count).toBe(1);
  });

  it("a second finger neither steals the grab nor ends it", () => {
    const { h, result, scrubbed, settles } = setup();
    act(() => {
      h().onPointerDown!(ev(1, 0, 0));
      h().onPointerDown!(ev(2, 500, 5));
      h().onPointerMove!(ev(2, 900, 10));
      h().onPointerUp!(ev(2, 900, 12, 0));
    });
    expect(result.current.phase).toBe("dragging");
    expect(scrubbed).toEqual([]);
    act(() => {
      h().onPointerMove!(ev(1, 10, 16));
      // A pause before letting go: no fling.
      h().onPointerMove!(ev(1, 10, 300));
      h().onPointerUp!(ev(1, 10, 300, 0));
    });
    expect(scrubbed).toEqual([10, 10]);
    expect(result.current.phase).toBe("idle");
    expect(settles.count).toBe(1);
  });

  it("a new grab mid-fling catches it", () => {
    const { h, result } = setup();
    flick(h, 1);
    act(() => {
      h().onPointerDown!(ev(2, 0, 100));
    });
    expect(frames.size).toBe(0);
    expect(result.current.phase).toBe("dragging");
  });

  it("a drag whose capture is lost ends, and does not block the next grab", () => {
    const { h, result, settles } = setup();
    act(() => {
      h().onPointerDown!(ev(1, 0, 0));
      h().onPointerMove!(ev(1, 10, 16));
      captured.delete(1);
      h().onLostPointerCapture!(ev(1, 10, 300, 0));
    });
    expect(result.current.phase).toBe("idle");
    expect(settles.count).toBe(1);
    act(() => {
      h().onPointerDown!(ev(2, 0, 400));
    });
    expect(result.current.phase).toBe("dragging");
  });

  it("a press after a drag lost its release unnoticed grabs afresh", () => {
    const { h, result, scrubbed } = setup();
    act(() => {
      h().onPointerDown!(ev(1, 0, 0));
      h().onPointerMove!(ev(1, 50, 16));
      // The pointerup never reaches the handlers; the capture is gone.
      captured.delete(1);
      h().onPointerDown!(ev(1, 200, 500));
      h().onPointerMove!(ev(1, 210, 516));
    });
    expect(result.current.phase).toBe("dragging");
    // Scrubbed from the new grab's anchor (origin 0 at pixel 200), not the old one.
    expect(scrubbed.at(-1)).toBe(10);
  });
});
