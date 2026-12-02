import { cleanup, render } from "@testing-library/react";
import { useRef, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setTouchMode } from "@plugins/primitives/plugins/dom/plugins/input-mode/web";
import { useSwipe } from "../internal/use-swipe";

// One touch is one swipe: the innermost edge swipe takes it (an app embedded
// in a pane runs its own Back, not both), and content that keeps its drags
// (`touch-action`, a map or a canvas) is never swiped over.

function EdgeSwipe({
  name,
  onSwipe,
  children,
}: {
  name: string;
  onSwipe: (name: string) => void;
  children?: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useSwipe(ref, { edge: "left", onSwipe: () => onSwipe(name) });
  return (
    <div ref={ref} data-testid={name}>
      {children}
    </div>
  );
}

function touch(target: Element, type: string, x: number, t: number) {
  const e = new Event(type, { bubbles: true, cancelable: true });
  const point = { identifier: 1, clientX: x, clientY: 300 };
  const list = type === "touchend" ? [] : [point];
  Object.defineProperties(e, {
    touches: { value: list },
    changedTouches: { value: [point] },
    timeStamp: { value: t },
  });
  target.dispatchEvent(e);
}

function swipeRight(target: Element) {
  touch(target, "touchstart", 5, 0);
  touch(target, "touchmove", 40, 50);
  touch(target, "touchmove", 200, 100);
  touch(target, "touchend", 200, 110);
}

beforeEach(() => {
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue({
    left: 0,
    top: 0,
    width: 400,
    height: 800,
    right: 400,
    bottom: 800,
    x: 0,
    y: 0,
    toJSON: () => ({}),
  });
});

afterEach(() => {
  setTouchMode("auto");
  cleanup();
  vi.restoreAllMocks();
});

describe("useSwipe", () => {
  it("an edge swipe runs", () => {
    const onSwipe = vi.fn();
    const { getByTestId } = render(
      <EdgeSwipe name="outer" onSwipe={onSwipe}>
        <p data-testid="content">content</p>
      </EdgeSwipe>,
    );
    swipeRight(getByTestId("content"));
    expect(onSwipe.mock.calls).toEqual([["outer"]]);
  });

  it("nested edge swipes: only the innermost runs", () => {
    const onSwipe = vi.fn();
    const { getByTestId } = render(
      <EdgeSwipe name="outer" onSwipe={onSwipe}>
        <EdgeSwipe name="inner" onSwipe={onSwipe}>
          <p data-testid="content">content</p>
        </EdgeSwipe>
      </EdgeSwipe>,
    );
    swipeRight(getByTestId("content"));
    expect(onSwipe.mock.calls).toEqual([["inner"]]);
  });

  it("content that keeps its drags is not swiped over", () => {
    const onSwipe = vi.fn();
    const { getByTestId } = render(
      <EdgeSwipe name="outer" onSwipe={onSwipe}>
        <div style={{ touchAction: "none" }}>
          <p data-testid="map">map</p>
        </div>
      </EdgeSwipe>,
    );
    swipeRight(getByTestId("map"));
    expect(onSwipe).not.toHaveBeenCalled();
  });
});

function mouse(target: EventTarget, type: string, x: number, t: number) {
  const e = new PointerEvent(type, {
    bubbles: true,
    cancelable: true,
    pointerType: "mouse",
    pointerId: 1,
    button: 0,
    clientX: x,
    clientY: 300,
  });
  Object.defineProperty(e, "timeStamp", { value: t });
  target.dispatchEvent(e);
}

function mouseSwipeRight(target: Element) {
  mouse(target, "pointerdown", 5, 0);
  mouse(window, "pointermove", 40, 50);
  mouse(window, "pointermove", 200, 100);
  mouse(window, "pointerup", 200, 110);
}

describe("useSwipe by a mouse", () => {
  it("never swipes while the mouse is a mouse", () => {
    const onSwipe = vi.fn();
    const { getByTestId } = render(
      <EdgeSwipe name="outer" onSwipe={onSwipe} />,
    );
    mouseSwipeRight(getByTestId("outer"));
    expect(onSwipe).not.toHaveBeenCalled();
  });

  it("swipes as a finger while Touch mode forces touch, and eats the click", () => {
    setTouchMode("on");
    const onSwipe = vi.fn();
    const { getByTestId } = render(
      <EdgeSwipe name="outer" onSwipe={onSwipe} />,
    );
    const el = getByTestId("outer");
    mouseSwipeRight(el);
    expect(onSwipe.mock.calls).toEqual([["outer"]]);
    const clicks = vi.fn();
    el.addEventListener("click", clicks);
    el.dispatchEvent(
      new MouseEvent("click", { bubbles: true, cancelable: true }),
    );
    expect(clicks).not.toHaveBeenCalled();
  });
});

// A swipe over a list (a sheet's body): the list scrolls where it can, and the
// swipe takes the finger where the list is at its end that way.

function ListSwipe({ onMove }: { onMove: (offset: number) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useSwipe(ref, { axis: "y", afterScroll: true, onMove, onRelease: () => {} });
  return (
    <div ref={ref} data-testid="list" style={{ overflowY: "auto" }}>
      <p data-testid="row">row</p>
    </div>
  );
}

function vertical(target: Element, type: string, y: number, t: number) {
  const e = new Event(type, { bubbles: true, cancelable: true });
  const point = { identifier: 1, clientX: 100, clientY: y };
  Object.defineProperties(e, {
    touches: { value: type === "touchend" ? [] : [point] },
    changedTouches: { value: [point] },
    timeStamp: { value: t },
  });
  target.dispatchEvent(e);
  return e;
}

function scrolled(list: HTMLElement, top: number) {
  Object.defineProperties(list, {
    scrollTop: { value: top, configurable: true },
    scrollHeight: { value: 2000, configurable: true },
    clientHeight: { value: 800, configurable: true },
  });
}

describe("useSwipe with afterScroll", () => {
  it("at the list's top, a drag down is the swipe's", () => {
    const onMove = vi.fn();
    const { getByTestId } = render(<ListSwipe onMove={onMove} />);
    scrolled(getByTestId("list"), 0);
    const row = getByTestId("row");
    vertical(row, "touchstart", 300, 0);
    const first = vertical(row, "touchmove", 304, 20);
    vertical(row, "touchmove", 400, 60);
    expect(first.defaultPrevented).toBe(true);
    expect(onMove).toHaveBeenLastCalledWith(100);
  });

  it("scrolled down, a drag down scrolls the list back up", () => {
    const onMove = vi.fn();
    const { getByTestId } = render(<ListSwipe onMove={onMove} />);
    scrolled(getByTestId("list"), 300);
    const row = getByTestId("row");
    vertical(row, "touchstart", 300, 0);
    const first = vertical(row, "touchmove", 304, 20);
    vertical(row, "touchmove", 400, 60);
    expect(first.defaultPrevented).toBe(false);
    expect(onMove).not.toHaveBeenCalled();
  });

  it("at the list's top, a drag up scrolls the list", () => {
    const onMove = vi.fn();
    const { getByTestId } = render(<ListSwipe onMove={onMove} />);
    scrolled(getByTestId("list"), 0);
    const row = getByTestId("row");
    vertical(row, "touchstart", 300, 0);
    const first = vertical(row, "touchmove", 296, 20);
    vertical(row, "touchmove", 200, 60);
    expect(first.defaultPrevented).toBe(false);
    expect(onMove).not.toHaveBeenCalled();
  });
});

// A swipe holds a touch once it locks onto its axis, not at its start: an
// edge Back around a vertical sheet drag gets the touches that go sideways,
// the sheet the ones that go down.

function SheetInPane({
  onBack,
  onSheet,
}: {
  onBack: () => void;
  onSheet: (offset: number) => void;
}) {
  const pane = useRef<HTMLDivElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  useSwipe(pane, { edge: "left", onSwipe: onBack });
  useSwipe(sheet, { axis: "y", onMove: onSheet, onRelease: () => {} });
  return (
    <div ref={pane}>
      {/* A grabber: `touch-none` for its own drag. */}
      <div ref={sheet} style={{ touchAction: "none" }}>
        <p data-testid="grabber">grabber</p>
      </div>
    </div>
  );
}

function at(target: Element, type: string, x: number, y: number, t: number) {
  const e = new Event(type, { bubbles: true, cancelable: true });
  const point = { identifier: 1, clientX: x, clientY: y };
  Object.defineProperties(e, {
    touches: { value: type === "touchend" ? [] : [point] },
    changedTouches: { value: [point] },
    timeStamp: { value: t },
  });
  target.dispatchEvent(e);
}

describe("useSwipe: who holds a touch", () => {
  it("sideways over an inner vertical swipe: the outer edge swipe runs", () => {
    const onBack = vi.fn();
    const onSheet = vi.fn();
    const { getByTestId } = render(
      <SheetInPane onBack={onBack} onSheet={onSheet} />,
    );
    swipeRight(getByTestId("grabber"));
    expect(onBack).toHaveBeenCalledTimes(1);
    expect(onSheet).not.toHaveBeenCalled();
  });

  it("down over it: the inner swipe holds it, the outer stands down", () => {
    const onBack = vi.fn();
    const onSheet = vi.fn();
    const { getByTestId } = render(
      <SheetInPane onBack={onBack} onSheet={onSheet} />,
    );
    const g = getByTestId("grabber");
    at(g, "touchstart", 5, 300, 0);
    at(g, "touchmove", 6, 340, 50);
    // Then sideways: the touch is the sheet's for good.
    at(g, "touchmove", 200, 360, 100);
    at(g, "touchend", 200, 360, 110);
    expect(onSheet).toHaveBeenCalled();
    expect(onBack).not.toHaveBeenCalled();
  });

  it("a control a finger drags is never swiped over", () => {
    const onSwipe = vi.fn();
    const { getByTestId } = render(
      <EdgeSwipe name="outer" onSwipe={onSwipe}>
        <input type="range" data-testid="range" />
        <div role="slider" aria-valuenow={0} data-testid="slider" />
      </EdgeSwipe>,
    );
    swipeRight(getByTestId("range"));
    swipeRight(getByTestId("slider"));
    expect(onSwipe).not.toHaveBeenCalled();
  });

  it("a finger-mouse pressing a scrollbar scrolls, never swipes", () => {
    setTouchMode("on");
    const onSwipe = vi.fn();
    const { getByTestId } = render(
      <EdgeSwipe name="outer" onSwipe={onSwipe} />,
    );
    const el = getByTestId("outer");
    Object.defineProperties(el, {
      scrollHeight: { value: 2000, configurable: true },
      clientHeight: { value: 800, configurable: true },
      clientWidth: { value: 4, configurable: true },
    });
    // offsetX 5 ≥ clientWidth 4: on the scrollbar strip.
    const down = new PointerEvent("pointerdown", {
      bubbles: true,
      pointerType: "mouse",
      pointerId: 1,
      button: 0,
      clientX: 5,
      clientY: 300,
    });
    Object.defineProperty(down, "offsetX", { value: 5 });
    el.dispatchEvent(down);
    mouse(window, "pointermove", 40, 50);
    mouse(window, "pointermove", 200, 100);
    mouse(window, "pointerup", 200, 110);
    expect(onSwipe).not.toHaveBeenCalled();
  });
});

// A sheet's grabber inside its scrolled panel: the panel's afterScroll swipe
// must not hand the grabber's touch to a scroll the grabber's touch-none rules
// out — the grabber drags the sheet.
function SheetWithGrabber({ onGrab }: { onGrab: (offset: number) => void }) {
  const panel = useRef<HTMLDivElement>(null);
  const strip = useRef<HTMLDivElement>(null);
  useSwipe(panel, { axis: "y", afterScroll: true, onRelease: () => {} });
  useSwipe(strip, { axis: "y", onMove: onGrab, onRelease: () => {} });
  return (
    <div ref={panel} data-testid="panel" style={{ overflowY: "auto" }}>
      <div ref={strip} style={{ touchAction: "none" }}>
        <p data-testid="grip">grip</p>
      </div>
    </div>
  );
}

describe("useSwipe: a grabber in a scrolled panel", () => {
  it("drags the sheet, the panel's scroll does not take it", () => {
    const onGrab = vi.fn();
    const { getByTestId } = render(<SheetWithGrabber onGrab={onGrab} />);
    scrolled(getByTestId("panel"), 300);
    const grip = getByTestId("grip");
    vertical(grip, "touchstart", 300, 0);
    vertical(grip, "touchmove", 304, 20);
    vertical(grip, "touchmove", 400, 60);
    expect(onGrab).toHaveBeenLastCalledWith(100);
  });
});

// A scroll the browser runs is nobody's swipe: an outer swipe on the same
// axis stands down once an inner afterScroll swipe let the touch scroll.
function ListInVertical({ onOuter }: { onOuter: (offset: number) => void }) {
  const outer = useRef<HTMLDivElement>(null);
  useSwipe(outer, { axis: "y", onMove: onOuter, onRelease: () => {} });
  return (
    <div ref={outer}>
      <ListSwipe onMove={() => {}} />
    </div>
  );
}

describe("useSwipe: the browser's scroll holds the touch", () => {
  it("an outer same-axis swipe stands down", () => {
    const onOuter = vi.fn();
    const { getByTestId } = render(<ListInVertical onOuter={onOuter} />);
    scrolled(getByTestId("list"), 300);
    const row = getByTestId("row");
    vertical(row, "touchstart", 300, 0);
    vertical(row, "touchmove", 304, 20);
    vertical(row, "touchmove", 400, 60);
    expect(onOuter).not.toHaveBeenCalled();
  });
});
