import { describe, it, expect, afterEach } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import { setDock, useDock } from "../internal/dock";

afterEach(() => {
  cleanup();
  setDock("a", null);
  setDock("b", null);
});

describe("phone tab bar dock", () => {
  it("floats with no bar, docks into the newest bar on screen", () => {
    const dock = renderHook(() => useDock());
    expect(dock.result.current).toBeNull();
    act(() => setDock("a", { left: 300, top: 780 }));
    expect(dock.result.current).toEqual({ left: 300, top: 780 });
    act(() => setDock("b", { left: 310, top: 790 }));
    expect(dock.result.current).toEqual({ left: 310, top: 790 });
    // The newer bar goes (its tab kept alive behind another): back to a.
    act(() => setDock("b", null));
    expect(dock.result.current).toEqual({ left: 300, top: 780 });
    act(() => setDock("a", null));
    expect(dock.result.current).toBeNull();
  });

  it("keeps the same snapshot for an unchanged slot", () => {
    act(() => setDock("a", { left: 1, top: 2 }));
    const dock = renderHook(() => useDock());
    const first = dock.result.current;
    act(() => setDock("a", { left: 1, top: 2 }));
    expect(dock.result.current).toBe(first);
  });
});
