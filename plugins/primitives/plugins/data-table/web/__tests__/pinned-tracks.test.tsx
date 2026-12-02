import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render } from "@testing-library/react";
import type { ReactElement } from "react";
import { DataTable, VIRTUALIZE_THRESHOLD } from "../internal/data-table";
import type { ColumnDef } from "../internal/types";

// A windowed table's content-sized column is pinned at the width it is first
// laid out at: the rows drawn later (a scroll, new rows) never move it.
// Unpinned, an `auto` track follows the cells in the DOM — which a window
// changes as it scrolls (Sonata's Library: the Composer header moved
// x 421 → 321 → 336 px).

type Row = { id: string; text: string };

const columns: ColumnDef<Row>[] = [
  { id: "text", header: "Text", cell: (r) => r.text },
  { id: "rest", header: "Rest", width: "minmax(0,1fr)", cell: () => "" },
];

function Table({ rows }: { rows: Row[] }): ReactElement {
  return (
    <div data-scroller style={{ overflowY: "auto" }}>
      <DataTable data={rows} columns={columns} rowKey={(r) => r.id} />
    </div>
  );
}

/** The table's grid: the element carrying the column template. */
const gridOf = (): HTMLElement =>
  [...document.querySelectorAll<HTMLElement>("div")].find(
    (el) => el.style.gridTemplateColumns !== "",
  )!;

/**
 * Lay the page out: the scroller shows 300 px, a row is 31 px, and an `auto`
 * track resolves to 10 px per character of the widest row drawn — the way a
 * content-sized track follows the cells in the DOM.
 */
function stubLayout(): void {
  const heightOf = (el: Element) =>
    el.hasAttribute("data-row-key")
      ? 31
      : el.hasAttribute("data-scroller")
        ? 300
        : 0;
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
    function (this: Element) {
      const h = heightOf(this);
      return { top: 0, bottom: h, height: h, width: 500 } as DOMRect;
    },
  );
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(
    function (this: HTMLElement) {
      return heightOf(this);
    },
  );
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockImplementation(
    function (this: HTMLElement) {
      return heightOf(this);
    },
  );
  vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(500);
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(500);
  const real = window.getComputedStyle.bind(window);
  vi.spyOn(window, "getComputedStyle").mockImplementation((el, pseudo) => {
    const style = real(el, pseudo);
    const template = (el as HTMLElement).style?.gridTemplateColumns;
    if (!template) return style;
    const widest = Math.max(
      0,
      ...[...el.querySelectorAll("[data-row-key]")].map(
        (row) => row.textContent?.length ?? 0,
      ),
    );
    // "auto minmax(0,1fr)" or "<px>px minmax(0,1fr)", resolved as a grid
    // does: one px length per track (the flexible one takes 200 px).
    const resolved = template
      // Top-level spaces only: `minmax(500px, 1fr)` is one track.
      .split(/ (?![^(]*\))/)
      .map((track) =>
        track === "auto"
          ? `${widest * 10}px`
          : track.endsWith("px")
            ? track
            : "200px",
      );
    return new Proxy(style, {
      get: (target, key) =>
        key === "gridTemplateColumns"
          ? resolved.join(" ")
          : Reflect.get(target, key),
    });
  });
}

const rowsOf = (n: number, text: (i: number) => string): Row[] =>
  Array.from({ length: n }, (_, i) => ({ id: `r${i}`, text: text(i) }));

afterEach(() => {
  vi.restoreAllMocks();
  cleanup();
});

describe("DataTable pinned content-sized columns", () => {
  it("a windowed table pins its auto column, and later rows never move it", () => {
    stubLayout();
    const view = render(
      <Table rows={rowsOf(VIRTUALIZE_THRESHOLD * 3, () => "abcde")} />,
    );
    // Pinned at the rows first drawn: "r0" + "abcde" … 7 characters.
    const pinned = gridOf().style.gridTemplateColumns;
    expect(pinned).toMatch(/^\d+px /);
    // Wider rows drawn in its place keep the column where it was.
    act(() =>
      view.rerender(
        <Table rows={rowsOf(VIRTUALIZE_THRESHOLD * 3, () => "x".repeat(40))} />,
      ),
    );
    expect(gridOf().style.gridTemplateColumns).toBe(pinned);
  });

  it("pins are dropped while the table draws every row, and taken anew", () => {
    stubLayout();
    const view = render(
      <Table rows={rowsOf(VIRTUALIZE_THRESHOLD * 3, () => "abcde")} />,
    );
    const first = gridOf().style.gridTemplateColumns;
    // A search narrows the rows: every row is drawn, the column is its own.
    act(() =>
      view.rerender(
        <Table rows={rowsOf(VIRTUALIZE_THRESHOLD, () => "abcde")} />,
      ),
    );
    expect(gridOf().style.gridTemplateColumns).toMatch(/^auto /);
    // Windowed again with wider rows: measured from them, never the old pin.
    act(() =>
      view.rerender(
        <Table rows={rowsOf(VIRTUALIZE_THRESHOLD * 3, () => "x".repeat(40))} />,
      ),
    );
    const again = gridOf().style.gridTemplateColumns;
    expect(again).toMatch(/^\d+px /);
    expect(again).not.toBe(first);
  });

  it("a plain table keeps its auto column content-sized", () => {
    stubLayout();
    render(<Table rows={rowsOf(VIRTUALIZE_THRESHOLD, () => "abcde")} />);
    expect(gridOf().style.gridTemplateColumns).toMatch(/^auto /);
  });
});
