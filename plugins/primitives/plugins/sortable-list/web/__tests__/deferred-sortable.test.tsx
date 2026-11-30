import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { useState } from "react";
import { DeferredSortableItem } from "@plugins/primitives/plugins/sortable-list/plugins/deferred-item/web";
import { DeferredSortableList } from "../internal/deferred-sortable";

afterEach(cleanup);

/** The item wrappers (each `DeferredSortableItem`'s one box). */
function wrappers(container: HTMLElement): HTMLElement[] {
  return [
    ...container.querySelectorAll<HTMLElement>("[data-testid^=count-]"),
  ].map((b) => b.parentElement!);
}

/** Press on an item's wrapper and move past the 4px activation distance:
 *  starts a drag only while a host is bound beside the item. */
function pointerDrag(el: HTMLElement) {
  fireEvent.pointerDown(el, {
    isPrimary: true,
    button: 0,
    clientX: 0,
    clientY: 0,
  });
  fireEvent.pointerMove(document, { isPrimary: true, clientX: 0, clientY: 20 });
  fireEvent.pointerUp(document, { isPrimary: true, clientX: 0, clientY: 20 });
}

// After a drag, dnd-kit swallows clicks for 50 ms (the click a
// real release fires); let it pass so the next click is a click.
afterEach(() => new Promise((r) => setTimeout(r, 60)));

/** A child with state of its own: if the item remounts, `n` resets. */
function Counter({ id }: { id: string }) {
  const [n, setN] = useState(0);
  return (
    <button data-testid={`count-${id}`} onClick={() => setN(n + 1)}>
      {n}
    </button>
  );
}

function List({
  enabled,
  onActiveChange,
}: {
  enabled: boolean;
  onActiveChange?: (id: string | null) => void;
}) {
  const ids = ["a", "b"];
  return (
    <DeferredSortableList
      enabled={enabled}
      items={ids}
      onMove={() => {}}
      onActiveChange={onActiveChange}
    >
      {ids.map((id) => (
        <DeferredSortableItem key={id} id={id}>
          {() => <Counter id={id} />}
        </DeferredSortableItem>
      ))}
    </DeferredSortableList>
  );
}

describe("DeferredSortableList", () => {
  it("binds no drag machinery while disabled", () => {
    const onActive = vi.fn();
    const { container } = render(
      <List enabled={false} onActiveChange={onActive} />,
    );
    pointerDrag(wrappers(container)[0]!);
    expect(onActive).not.toHaveBeenCalled();
  });

  it("makes every item a pointer drag source while enabled", () => {
    const onActive = vi.fn();
    const { container } = render(<List enabled onActiveChange={onActive} />);
    pointerDrag(wrappers(container)[1]!);
    expect(onActive).toHaveBeenCalledWith("b");
  });

  it("never makes the wrapper a focusable fake button around the item", () => {
    const { container } = render(<List enabled />);
    for (const w of wrappers(container)) {
      expect(w.getAttribute("role")).toBeNull();
      expect(w.hasAttribute("tabindex")).toBe(false);
      expect(w.hasAttribute("aria-roledescription")).toBe(false);
    }
  });

  it("never remounts an item when it flips", async () => {
    const { container, getByTestId, rerender } = render(
      <List enabled={false} />,
    );
    const button = getByTestId("count-a");
    fireEvent.click(button);
    expect(button.textContent).toBe("1");

    const onActive = vi.fn();
    rerender(<List enabled onActiveChange={onActive} />);
    // The same node, with its state: the host bound beside the item.
    expect(getByTestId("count-a")).toBe(button);
    expect(button.textContent).toBe("1");
    pointerDrag(wrappers(container)[0]!);
    expect(onActive).toHaveBeenCalledWith("a");
    await new Promise((r) => setTimeout(r, 60));

    rerender(<List enabled={false} />);
    expect(getByTestId("count-a")).toBe(button);
  });

  it("throws for an item outside a deferred list", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() =>
      render(<DeferredSortableItem id="x">{() => null}</DeferredSortableItem>),
    ).toThrow(/outside a DeferredSortableList/);
  });
});
