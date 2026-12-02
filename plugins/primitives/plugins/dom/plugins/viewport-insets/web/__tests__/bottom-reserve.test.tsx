import { describe, it, expect, afterEach } from "vitest";
import { cleanup, renderHook } from "@testing-library/react";
import {
  useBottomReserve,
  useReserveBottom,
  type BottomReserver,
  type BottomReserveScope,
} from "../internal/bottom-reserve";

afterEach(cleanup);

function reserve(px: number, kind: BottomReserver = "control") {
  return renderHook(({ px }: { px: number }) => useReserveBottom(kind, px), {
    initialProps: { px },
  });
}

function read(scope: BottomReserveScope = "all") {
  return renderHook(() => useBottomReserve(scope));
}

describe("bottom reserve", () => {
  it("is 0 with no reservation, and the largest one otherwise", () => {
    const all = read();
    expect(all.result.current).toBe(0);
    const a = reserve(80);
    const b = reserve(120);
    expect(all.result.current).toBe(120);
    b.unmount();
    expect(all.result.current).toBe(80);
    a.rerender({ px: 0 });
    expect(all.result.current).toBe(0);
  });

  it("follows a reservation that changes, and drops it on unmount", () => {
    const all = read();
    const a = reserve(50);
    a.rerender({ px: 90 });
    expect(all.result.current).toBe(90);
    a.unmount();
    expect(all.result.current).toBe(0);
  });

  it("reads the surfaces alone for a floating control, both for a stack", () => {
    const all = read("all");
    const surfaces = read("surface");
    reserve(200, "surface");
    const control = reserve(300, "control");
    expect(surfaces.result.current).toBe(200);
    expect(all.result.current).toBe(300);
    control.unmount();
    expect(all.result.current).toBe(200);
  });
});
