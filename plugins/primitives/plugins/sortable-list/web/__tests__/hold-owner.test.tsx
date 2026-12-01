import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setTouchMode } from "@plugins/primitives/plugins/dom/plugins/input-mode/web";
import { holdOwnerProps } from "@plugins/primitives/plugins/dom/plugins/gestures/web";
import { DRAG_ACTIVATION } from "@plugins/primitives/plugins/dom/plugins/gestures/core";
import { SortableItem } from "../internal/sortable-item";
import { SortableList } from "../internal/sortable-list";

beforeEach(() => {
  vi.useFakeTimers();
  act(() => setTouchMode("on"));
});
afterEach(() => {
  cleanup();
  act(() => setTouchMode("auto"));
  vi.useRealTimers();
});

const IDS = ["a", "b"];

/** Whole-item sortables whose row owns its hold while `owned` (a selectable
 *  row at rest). */
function List({
  owned,
  onActive,
}: {
  owned: boolean;
  onActive: (id: string | null) => void;
}) {
  return (
    <SortableList items={IDS} onMove={() => {}} onActiveChange={onActive}>
      {IDS.map((id) => (
        <SortableItem key={id} id={id}>
          {() => (
            <div data-testid={`row-${id}`} {...holdOwnerProps(owned)}>
              {id}
            </div>
          )}
        </SortableItem>
      ))}
    </SortableList>
  );
}

/** A finger held past the touch drag's delay, still. */
function hold(el: HTMLElement): void {
  const touch = { clientX: 5, clientY: 5, identifier: 1, target: el };
  fireEvent.touchStart(el, { touches: [touch], changedTouches: [touch] });
  act(() => {
    vi.advanceTimersByTime(DRAG_ACTIVATION.touch.delay + 50);
  });
  fireEvent.touchEnd(el, { touches: [], changedTouches: [touch] });
}

describe("touch drag and a hold owner", () => {
  it("does not drag a row whose hold is its own (it selects)", () => {
    const onActive = vi.fn();
    const { getByTestId } = render(<List owned onActive={onActive} />);
    hold(getByTestId("row-a"));
    expect(onActive).not.toHaveBeenCalledWith("a");
  });

  it("drags the same row once its hold is free (selection mode)", () => {
    const onActive = vi.fn();
    const { getByTestId } = render(<List owned={false} onActive={onActive} />);
    hold(getByTestId("row-a"));
    expect(onActive).toHaveBeenCalledWith("a");
  });
});
