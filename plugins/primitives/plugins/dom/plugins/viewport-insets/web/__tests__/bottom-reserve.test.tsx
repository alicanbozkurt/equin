import { describe, it, expect, afterEach } from "vitest";
import { cleanup, renderHook } from "@testing-library/react";
import { useBottomReserve, useReserveBottom } from "../internal/bottom-reserve";

afterEach(cleanup);

function reserve(px: number) {
  return renderHook(({ px }: { px: number }) => useReserveBottom(px), {
    initialProps: { px },
  });
}

describe("bottom reserve", () => {
  it("is 0 with no reservation, and the largest one otherwise", () => {
    const read = renderHook(() => useBottomReserve());
    expect(read.result.current).toBe(0);
    const a = reserve(80);
    const b = reserve(120);
    expect(read.result.current).toBe(120);
    b.unmount();
    expect(read.result.current).toBe(80);
    a.rerender({ px: 0 });
    expect(read.result.current).toBe(0);
  });

  it("follows a reservation that changes, and drops it on unmount", () => {
    const read = renderHook(() => useBottomReserve());
    const a = reserve(50);
    a.rerender({ px: 90 });
    expect(read.result.current).toBe(90);
    a.unmount();
    expect(read.result.current).toBe(0);
  });
});
