import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { SortableItem } from "../internal/sortable-item";
import { SortableList } from "../internal/sortable-list";

afterEach(cleanup);
// After a drag, dnd-kit swallows clicks for 50 ms.
afterEach(() => new Promise((r) => setTimeout(r, 60)));

const IDS = ["a", "b"];

/** A whole-item sortable whose item holds its own control (a row's button). */
function WholeItemList({
  onActive,
}: {
  onActive?: (id: string | null) => void;
}) {
  return (
    <SortableList items={IDS} onMove={() => {}} onActiveChange={onActive}>
      {IDS.map((id) => (
        <SortableItem key={id} id={id}>
          {() => <button data-testid={`row-${id}`}>{id}</button>}
        </SortableItem>
      ))}
    </SortableList>
  );
}

describe("SortableItem, whole item (no handle)", () => {
  it("leaves the item's own control its one interactive element and tab stop", () => {
    const { getByTestId } = render(<WholeItemList />);
    for (const id of IDS) {
      const wrapper = getByTestId(`row-${id}`).parentElement!;
      expect(wrapper.getAttribute("role")).toBeNull();
      expect(wrapper.hasAttribute("tabindex")).toBe(false);
      expect(wrapper.hasAttribute("aria-roledescription")).toBe(false);
    }
  });

  it("still drags by pointer from anywhere on the item", () => {
    const onActive = vi.fn();
    const { getByTestId } = render(<WholeItemList onActive={onActive} />);
    const wrapper = getByTestId("row-a").parentElement!;
    fireEvent.pointerDown(wrapper, {
      isPrimary: true,
      button: 0,
      clientX: 0,
      clientY: 0,
    });
    fireEvent.pointerMove(document, {
      isPrimary: true,
      clientX: 0,
      clientY: 20,
    });
    fireEvent.pointerUp(document, { isPrimary: true, clientX: 0, clientY: 20 });
    expect(onActive).toHaveBeenCalledWith("a");
  });

  it("is refused under a keyboard list: the whole item has no keyboard activator", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() =>
      render(
        <SortableList items={IDS} onMove={() => {}} keyboard>
          <SortableItem id="a">{() => null}</SortableItem>
        </SortableList>,
      ),
    ).toThrow(/needs a handle/);
  });
});

describe("SortableItem, by a handle", () => {
  it("puts the sortable a11y attributes and the keyboard drag on the handle", () => {
    const onActive = vi.fn();
    const { getByTestId } = render(
      <SortableList
        items={IDS}
        onMove={() => {}}
        keyboard
        onActiveChange={onActive}
      >
        {IDS.map((id) => (
          <SortableItem key={id} id={id} handle>
            {({ handleProps }) => (
              <button data-testid={`grip-${id}`} {...handleProps}>
                grip
              </button>
            )}
          </SortableItem>
        ))}
      </SortableList>,
    );
    const grip = getByTestId("grip-a");
    expect(grip.getAttribute("aria-roledescription")).toBe("sortable");
    expect(grip.parentElement!.hasAttribute("tabindex")).toBe(false);
    fireEvent.keyDown(grip, { code: "Space" });
    expect(onActive).toHaveBeenCalledWith("a");
    fireEvent.keyDown(grip, { code: "Escape" });
  });
});
