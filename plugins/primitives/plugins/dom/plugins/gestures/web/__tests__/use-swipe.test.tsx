import { cleanup, render } from "@testing-library/react";
import { useRef, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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
