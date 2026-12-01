import { describe, it, expect, afterEach } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import type { PhoneActionOpenState } from "../slots";
import { useExternallyOpenAction } from "../internal/external-open";

afterEach(cleanup);

function openState(): PhoneActionOpenState & { listeners: Set<() => void> } {
  let open = false;
  const listeners = new Set<() => void>();
  return {
    listeners,
    subscribe: (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    isOpen: () => open,
    setOpen: (next) => {
      open = next;
      for (const l of listeners) l();
    },
  };
}

describe("an action whose open state lives outside the button", () => {
  it("is open while its state says so, whoever opened it", () => {
    const wish = openState();
    const actions = [{ id: "apps" }, { id: "wish", open: wish }];
    const hook = renderHook(() => useExternallyOpenAction(actions));
    expect(hook.result.current).toBeNull();
    act(() => wish.setOpen(true));
    expect(hook.result.current).toBe("wish");
    act(() => wish.setOpen(false));
    expect(hook.result.current).toBeNull();
  });

  it("stops listening when unmounted", () => {
    const wish = openState();
    const actions = [{ id: "wish", open: wish }];
    const hook = renderHook(() => useExternallyOpenAction(actions));
    expect(wish.listeners.size).toBe(1);
    hook.unmount();
    expect(wish.listeners.size).toBe(0);
  });
});
