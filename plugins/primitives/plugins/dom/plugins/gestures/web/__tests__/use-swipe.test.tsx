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
