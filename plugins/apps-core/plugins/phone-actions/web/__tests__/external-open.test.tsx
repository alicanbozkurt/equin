import { describe, it, expect, afterEach } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import type { PhoneActionOpenState } from "../slots";
import {
  useExternallyOpenAction,
  usePresentOpenActions,
} from "../internal/external-open";

afterEach(cleanup);

function openState(): PhoneActionOpenState & {
  listeners: Set<() => void>;
  presenters: () => number;
} {
  let open = false;
  let presenters = 0;
  const listeners = new Set<() => void>();
  return {
    listeners,
    presenters: () => presenters,
    present: () => {
      presenters += 1;
      return () => {
        presenters -= 1;
      };
    },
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

describe("presenting the actions the button would draw", () => {
  it("presents each outside-kept action while it is in the list", () => {
    const wish = openState();
    const all = [{ id: "apps" }, { id: "wish", open: wish }];
    const none: typeof all = [];
    const hook = renderHook(({ shown }) => usePresentOpenActions(shown), {
      initialProps: { shown: all },
    });
    expect(wish.presenters()).toBe(1);
    // The button stops drawing it (hidden, or a held button not held for it).
    hook.rerender({ shown: none });
    expect(wish.presenters()).toBe(0);
    hook.rerender({ shown: all });
    expect(wish.presenters()).toBe(1);
    hook.unmount();
    expect(wish.presenters()).toBe(0);
  });
});
