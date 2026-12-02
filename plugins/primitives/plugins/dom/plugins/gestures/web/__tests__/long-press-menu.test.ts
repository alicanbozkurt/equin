import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  onTestFinished,
  vi,
} from "vitest";
import { setTouchMode } from "@plugins/primitives/plugins/dom/plugins/input-mode/web";
import { LONG_PRESS_MS } from "../../core";
import {
  claimPress,
  closeWhenHoldDrags,
  installLongPressMenu,
  isHeldPickUp,
} from "../internal/long-press-menu";
import { HOLD_RING_SHOW_MS, pickUpByTouch } from "../internal/hold-feedback";

let uninstall: () => void;
let target: HTMLElement;
let menus: PointerEvent[];
let take: boolean;

function pointer(
  type: string,
  init: {
    x?: number;
    y?: number;
    id?: number;
    kind?: string;
    button?: number;
  } = {},
): PointerEvent {
  return new PointerEvent(type, {
    button: init.button ?? 0,
    bubbles: true,
    cancelable: true,
    clientX: init.x ?? 10,
    clientY: init.y ?? 10,
    pointerId: init.id ?? 1,
    pointerType: init.kind ?? "touch",
    isPrimary: (init.id ?? 1) === 1,
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  uninstall = installLongPressMenu();
  target = document.createElement("div");
  document.body.append(target);
  menus = [];
  take = true;
  target.addEventListener("contextmenu", (e) => {
    menus.push(e as PointerEvent);
    if (take) e.preventDefault();
  });
});

afterEach(() => {
  setTouchMode("auto");
  uninstall();
  target.remove();
  vi.useRealTimers();
});

describe("a touch long-press", () => {
  it("dispatches a contextmenu at the finger once held", () => {
    target.dispatchEvent(pointer("pointerdown", { x: 30, y: 40 }));
    vi.advanceTimersByTime(LONG_PRESS_MS - 1);
    expect(menus).toHaveLength(0);
    vi.advanceTimersByTime(1);
    expect(menus).toHaveLength(1);
    expect(menus[0]!.clientX).toBe(30);
    expect(menus[0]!.clientY).toBe(40);
    expect(menus[0]!.pointerType).toBe("touch");
  });

  it("holds the page's text selection off until a claimed press lifts", () => {
    target.dispatchEvent(pointer("pointerdown"));
    vi.advanceTimersByTime(LONG_PRESS_MS);
    const style = target.style;
    expect(style.getPropertyValue("-webkit-user-select")).toBe("none");
    target.dispatchEvent(pointer("pointerup"));
    expect(style.getPropertyValue("-webkit-user-select")).toBe("");
  });

  it("never fires for a pen (the platform's own hold is its menu)", () => {
    target.dispatchEvent(pointer("pointerdown", { kind: "pen" }));
    vi.advanceTimersByTime(LONG_PRESS_MS * 2);
    expect(menus).toHaveLength(0);
  });

  it("never fires for a mouse (its right-click is the contextmenu)", () => {
    target.dispatchEvent(pointer("pointerdown", { kind: "mouse" }));
    vi.advanceTimersByTime(LONG_PRESS_MS * 2);
    expect(menus).toHaveLength(0);
  });

  it("never fires once the finger drifts past the slop", () => {
    target.dispatchEvent(pointer("pointerdown", { x: 10 }));
    target.dispatchEvent(pointer("pointermove", { x: 30 }));
    vi.advanceTimersByTime(LONG_PRESS_MS);
    expect(menus).toHaveLength(0);
  });

  it("never fires once the finger lifts", () => {
    target.dispatchEvent(pointer("pointerdown"));
    target.dispatchEvent(pointer("pointerup"));
    vi.advanceTimersByTime(LONG_PRESS_MS);
    expect(menus).toHaveLength(0);
  });

  it("never fires when a second finger joins", () => {
    target.dispatchEvent(pointer("pointerdown"));
    target.dispatchEvent(pointer("pointerdown", { id: 2 }));
    vi.advanceTimersByTime(LONG_PRESS_MS);
    expect(menus).toHaveLength(0);
  });

  it("swallows the browser's own menu while a drag holds the press", () => {
    target.dispatchEvent(pointer("pointerdown"));
    target.addEventListener("touchstart", (e) => claimPress(e), {
      once: true,
    });
    target.dispatchEvent(new Event("touchstart", { bubbles: true }));
    const native = pointer("contextmenu");
    target.dispatchEvent(native);
    expect(menus).toHaveLength(0);
    expect(native.defaultPrevented).toBe(true);
  });

  it("a new press forgets the click a claimed release owed", () => {
    target.dispatchEvent(pointer("pointerdown"));
    vi.advanceTimersByTime(LONG_PRESS_MS);
    target.dispatchEvent(pointer("pointerup"));
    target.dispatchEvent(pointer("pointerdown"));
    target.dispatchEvent(pointer("pointerup"));
    const clicks = vi.fn();
    target.addEventListener("click", clicks);
    target.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(clicks).toHaveBeenCalledTimes(1);
  });

  it("stands down when a drag takes the press", () => {
    target.dispatchEvent(pointer("pointerdown"));
    const touchStart = new Event("touchstart", { bubbles: true });
    target.addEventListener("touchstart", (e) => claimPress(e), {
      once: true,
    });
    target.dispatchEvent(touchStart);
    vi.advanceTimersByTime(LONG_PRESS_MS);
    expect(menus).toHaveLength(0);
  });

  it("leaves text entry to the browser's own long-press", () => {
    const input = document.createElement("input");
    target.append(input);
    input.dispatchEvent(pointer("pointerdown"));
    vi.advanceTimersByTime(LONG_PRESS_MS);
    expect(menus).toHaveLength(0);
  });

  it("swallows the browser's own menu after a claimed one, and the release's click", () => {
    target.dispatchEvent(pointer("pointerdown"));
    vi.advanceTimersByTime(LONG_PRESS_MS);
    const native = pointer("contextmenu");
    target.dispatchEvent(native);
    expect(menus).toHaveLength(1);
    expect(native.defaultPrevented).toBe(true);
    target.dispatchEvent(pointer("pointerup"));
    const clicks = vi.fn();
    target.addEventListener("click", clicks);
    target.dispatchEvent(
      new MouseEvent("click", { bubbles: true, cancelable: true }),
    );
    expect(clicks).not.toHaveBeenCalled();
    // Only that one click.
    target.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(clicks).toHaveBeenCalledTimes(1);
  });

  it("lets the browser's own menu be the one when it comes first (Android)", () => {
    target.dispatchEvent(pointer("pointerdown"));
    vi.advanceTimersByTime(LONG_PRESS_MS - 50);
    target.dispatchEvent(pointer("contextmenu"));
    vi.advanceTimersByTime(100);
    expect(menus).toHaveLength(1);
    target.dispatchEvent(pointer("pointerup"));
    const clicks = vi.fn();
    target.addEventListener("click", clicks);
    target.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(clicks).toHaveBeenCalledTimes(1);
  });

  it("cancels a claimed release's touchend, so its mouse events never dismiss the menu", () => {
    target.dispatchEvent(pointer("pointerdown"));
    vi.advanceTimersByTime(LONG_PRESS_MS);
    target.dispatchEvent(pointer("pointerup"));
    const end = new TouchEvent("touchend", { bubbles: true, cancelable: true });
    target.dispatchEvent(end);
    expect(end.defaultPrevented).toBe(true);
  });

  it("leaves a tap's touchend alone", () => {
    target.dispatchEvent(pointer("pointerdown"));
    target.dispatchEvent(pointer("pointerup"));
    const end = new TouchEvent("touchend", { bubbles: true, cancelable: true });
    target.dispatchEvent(end);
    expect(end.defaultPrevented).toBe(false);
  });

  describe("a hold a drag picked up", () => {
    function pickUp(): Event {
      target.dispatchEvent(pointer("pointerdown"));
      const start = new Event("touchstart", { bubbles: true });
      target.addEventListener("touchstart", (e) => claimPress(e), {
        once: true,
      });
      target.dispatchEvent(start);
      vi.advanceTimersByTime(250);
      pickUpByTouch(start, null);
      return start;
    }

    function release(x = 10): { end: TouchEvent; clicks: () => number } {
      target.dispatchEvent(pointer("pointerup", { x, y: x }));
      const end = new TouchEvent("touchend", {
        bubbles: true,
        cancelable: true,
      });
      target.dispatchEvent(end);
      const clicks = vi.fn();
      target.addEventListener("click", clicks);
      target.dispatchEvent(
        new MouseEvent("click", { bubbles: true, cancelable: true }),
      );
      return { end, clicks: () => clicks.mock.calls.length };
    }

    it("opens the item's menu at the pick-up, the finger still down", () => {
      pickUp();
      expect(menus).toHaveLength(1);
      expect(menus[0]!.pointerType).toBe("touch");
      expect(isHeldPickUp(menus[0]!)).toBe(true);
    });

    it("let go in place: the menu stays open, its click is eaten, no second menu", () => {
      const close = vi.fn();
      target.addEventListener("contextmenu", () => closeWhenHoldDrags(close));
      pickUp();
      const { end, clicks } = release();
      vi.advanceTimersByTime(10);
      expect(menus).toHaveLength(1);
      expect(close).not.toHaveBeenCalled();
      expect(end.defaultPrevented).toBe(true);
      expect(clicks()).toBe(0);
      // Nothing is held any more: a later move closes nothing.
      target.dispatchEvent(pointer("pointermove", { x: 60, y: 60 }));
      expect(close).not.toHaveBeenCalled();
    });

    it("moved past the slop: the popups opened for it close, the drag goes on", () => {
      const close = vi.fn();
      target.addEventListener("contextmenu", () => closeWhenHoldDrags(close));
      pickUp();
      target.dispatchEvent(pointer("pointermove", { x: 14, y: 10 }));
      expect(close).not.toHaveBeenCalled();
      target.dispatchEvent(pointer("pointermove", { x: 60, y: 60 }));
      expect(close).toHaveBeenCalledTimes(1);
      target.dispatchEvent(pointer("pointermove", { x: 90, y: 90 }));
      release(90);
      vi.advanceTimersByTime(10);
      expect(close).toHaveBeenCalledTimes(1);
      expect(menus).toHaveLength(1);
    });

    it("holds nothing for a popup opened without a held pick-up", () => {
      const close = vi.fn();
      const unsubscribe = closeWhenHoldDrags(close);
      pickUp();
      target.dispatchEvent(pointer("pointermove", { x: 60, y: 60 }));
      expect(close).not.toHaveBeenCalled();
      unsubscribe();
    });

    it("reads a menu cancelled by a drag's window listener as not taken", () => {
      take = false;
      const dragCancels = (e: Event): void => e.preventDefault();
      window.addEventListener("contextmenu", dragCancels);
      onTestFinished(() =>
        window.removeEventListener("contextmenu", dragCancels),
      );
      pickUp();
      expect(menus).toHaveLength(1);
      // Not taken at the pick-up: dispatched again once let go in place.
      window.removeEventListener("contextmenu", dragCancels);
      release();
      vi.advanceTimersByTime(0);
      expect(menus).toHaveLength(2);
      expect(isHeldPickUp(menus[1]!)).toBe(false);
    });

    it("a held pick-up a handler declines opens on the release in place", () => {
      take = false;
      pickUp();
      expect(menus).toHaveLength(1);
      take = true;
      const { clicks } = release();
      expect(clicks()).toBe(0);
      vi.advanceTimersByTime(0);
      expect(menus).toHaveLength(2);
    });

    it("opens nothing more once it moved (a drag)", () => {
      take = false;
      pickUp();
      target.dispatchEvent(pointer("pointermove", { x: 60, y: 60 }));
      target.dispatchEvent(pointer("pointerup", { x: 60, y: 60 }));
      vi.advanceTimersByTime(10);
      expect(menus).toHaveLength(1);
    });

    it("opens nothing for a press let go before the pick-up (a tap)", () => {
      target.dispatchEvent(pointer("pointerdown"));
      const start = new Event("touchstart", { bubbles: true });
      target.addEventListener("touchstart", (e) => claimPress(e), {
        once: true,
      });
      target.dispatchEvent(start);
      target.dispatchEvent(pointer("pointerup"));
      vi.advanceTimersByTime(LONG_PRESS_MS);
      expect(menus).toHaveLength(0);
    });
  });

  it("leaves the browser's long-press alone when nobody wants a menu", () => {
    take = false;
    target.dispatchEvent(pointer("pointerdown"));
    vi.advanceTimersByTime(LONG_PRESS_MS);
    const native = pointer("contextmenu");
    target.dispatchEvent(native);
    expect(menus).toHaveLength(2);
    expect(native.defaultPrevented).toBe(false);
  });
});

describe("a mouse while Touch mode forces touch", () => {
  beforeEach(() => setTouchMode("on"));

  it("long-presses as a finger, and its menu says touch", () => {
    target.dispatchEvent(pointer("pointerdown", { kind: "mouse" }));
    vi.advanceTimersByTime(LONG_PRESS_MS);
    expect(menus).toHaveLength(1);
    expect(menus[0]!.pointerType).toBe("touch");
    // The release's click is eaten, as a finger's is.
    target.dispatchEvent(pointer("pointerup", { kind: "mouse" }));
    const clicks = vi.fn();
    target.addEventListener("click", clicks);
    target.dispatchEvent(
      new MouseEvent("click", { bubbles: true, cancelable: true }),
    );
    expect(clicks).not.toHaveBeenCalled();
  });

  it("leaves a right-button press to its own contextmenu", () => {
    target.dispatchEvent(pointer("pointerdown", { kind: "mouse", button: 2 }));
    vi.advanceTimersByTime(LONG_PRESS_MS * 2);
    expect(menus).toHaveLength(0);
  });

  it("stands down when a drag claims the press's pointerdown", () => {
    target.addEventListener("pointerdown", (e) => claimPress(e), {
      once: true,
    });
    target.dispatchEvent(pointer("pointerdown", { kind: "mouse" }));
    vi.advanceTimersByTime(LONG_PRESS_MS);
    expect(menus).toHaveLength(0);
  });
});

describe("hold feedback", () => {
  let vibrate: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vibrate = vi.fn(() => true);
    Object.defineProperty(navigator, "vibrate", {
      value: vibrate,
      configurable: true,
    });
    Object.defineProperty(navigator, "userActivation", {
      value: { hasBeenActive: true, isActive: false },
      configurable: true,
    });
  });

  afterEach(() => {
    Reflect.deleteProperty(navigator, "vibrate");
    Reflect.deleteProperty(navigator, "userActivation");
  });

  const ring = () => document.querySelector<HTMLElement>("[data-hold-ring]");

  it("draws a ring at the finger once the press outlasts a tap", () => {
    target.dispatchEvent(pointer("pointerdown", { x: 100, y: 200 }));
    vi.advanceTimersByTime(HOLD_RING_SHOW_MS - 1);
    expect(ring()).toBeNull();
    vi.advanceTimersByTime(1);
    const el = ring();
    expect(el).not.toBeNull();
    expect(el!.style.left).toBe("76px");
    expect(el!.style.top).toBe("176px");
    target.dispatchEvent(pointer("pointerup"));
  });

  it("draws nothing for a tap or a mouse", async () => {
    target.dispatchEvent(pointer("pointerdown"));
    vi.advanceTimersByTime(HOLD_RING_SHOW_MS - 50);
    target.dispatchEvent(pointer("pointerup"));
    vi.advanceTimersByTime(LONG_PRESS_MS);
    target.dispatchEvent(pointer("pointerdown", { kind: "mouse" }));
    vi.advanceTimersByTime(LONG_PRESS_MS);
    await Promise.resolve();
    expect(ring()).toBeNull();
    expect(vibrate).not.toHaveBeenCalled();
  });

  it("ticks and lets the ring go when a long-press opens a menu", async () => {
    target.dispatchEvent(pointer("pointerdown"));
    vi.advanceTimersByTime(LONG_PRESS_MS);
    expect(vibrate).toHaveBeenCalledTimes(1);
    await Promise.resolve();
    expect(ring()).toBeNull();
  });

  it("never ticks when nobody took the long-press", async () => {
    take = false;
    target.dispatchEvent(pointer("pointerdown"));
    vi.advanceTimersByTime(LONG_PRESS_MS);
    expect(vibrate).not.toHaveBeenCalled();
    await Promise.resolve();
    expect(ring()).toBeNull();
  });

  it("ticks when the browser's own menu came first and a handler took it", () => {
    target.dispatchEvent(pointer("pointerdown"));
    vi.advanceTimersByTime(LONG_PRESS_MS - 50);
    target.dispatchEvent(pointer("contextmenu"));
    expect(vibrate).not.toHaveBeenCalled();
    vi.advanceTimersByTime(0);
    expect(vibrate).toHaveBeenCalledTimes(1);
  });

  it("no tick before the page's first activation (Chrome refuses it)", () => {
    Object.defineProperty(navigator, "userActivation", {
      value: { hasBeenActive: false, isActive: false },
      configurable: true,
    });
    target.dispatchEvent(pointer("pointerdown"));
    vi.advanceTimersByTime(LONG_PRESS_MS);
    expect(menus).toHaveLength(1);
    expect(vibrate).not.toHaveBeenCalled();
  });

  function dragPress(): Event {
    target.dispatchEvent(pointer("pointerdown"));
    target.addEventListener("touchstart", (e) => claimPress(e), {
      once: true,
    });
    const start = new Event("touchstart", { bubbles: true });
    target.dispatchEvent(start);
    return start;
  }

  it("a drag's pick-up ticks, lets the ring go and pops the item", async () => {
    const animate = vi.spyOn(Element.prototype, "animate");
    onTestFinished(() => animate.mockRestore());
    const start = dragPress();
    vi.advanceTimersByTime(HOLD_RING_SHOW_MS);
    expect(ring()).not.toBeNull();
    pickUpByTouch(start, target);
    expect(vibrate).toHaveBeenCalledTimes(1);
    expect(animate.mock.contexts).toContain(target);
    await Promise.resolve();
    expect(ring()).toBeNull();
  });

  it("a drag's hold drifting lets the ring go", async () => {
    dragPress();
    vi.advanceTimersByTime(HOLD_RING_SHOW_MS);
    target.dispatchEvent(pointer("pointermove", { x: 40 }));
    await Promise.resolve();
    expect(ring()).toBeNull();
    expect(vibrate).not.toHaveBeenCalled();
  });
});
