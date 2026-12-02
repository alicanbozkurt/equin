import { describe, it, expect, afterEach } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import {
  PluginProvider,
  type LoadedPlugin,
} from "@plugins/framework/plugins/web-sdk/core";
import {
  foldGroupExpandKey,
  HELD_ROW_KEYS_ATTR,
  type ViewState,
} from "@plugins/primitives/plugins/data-view/core";
import {
  type DataViewFoldGroup,
  type DataViewRenderProps,
  type FieldDef,
} from "@plugins/primitives/plugins/data-view/web";
import { ListView } from "../components/list-view";

// `fold.by`: rows the fold does not keep gather into one fold row per value
// of the field, at the value's first row; a press opens it in place.
const plugin = {
  id: "data-view-list-fold-by-test",
  description: "list fold-by fixture",
  contributions: [],
} as unknown as LoadedPlugin;

type Row = { id: string; bundle: string | null; needsYou: boolean };

const FIELDS: FieldDef<Row>[] = [
  { id: "id", label: "Id", type: "text", value: (r) => r.id, primary: true },
  { id: "bundle", label: "Bundle", type: "text", value: (r) => r.bundle },
  {
    id: "needsYou",
    label: "Needs you",
    type: "bool",
    value: (r) => r.needsYou,
  },
];

const ROWS: Row[] = [
  { id: "a", bundle: "code", needsYou: false },
  { id: "b", bundle: null, needsYou: false },
  { id: "c", bundle: "code", needsYou: true },
  { id: "d", bundle: "news", needsYou: false },
  { id: "e", bundle: "code", needsYou: false },
];

const STATE: ViewState = {
  sort: [],
  query: "",
  filter: null,
  fold: { by: "bundle" },
};

function renderList(over: Partial<DataViewRenderProps<Row>> = {}): {
  changes: { id: string; expanded: boolean }[][];
} {
  const changes: { id: string; expanded: boolean }[][] = [];
  const props: DataViewRenderProps<Row> = {
    revealSelection: true,
    placement: {},
    rows: ROWS,
    fields: FIELDS,
    rowKey: (r) => r.id,
    state: STATE,
    setSort: () => {},
    setSortDirection: () => {},
    updateViewOptions: () => {},
    hideField: () => {},
    sortHeader: { active: [], sortable: new Set<string>() },
    setFilter: () => {},
    setExpanded: (c) => changes.push([...c]),
    now: 0,
    groupOrder: "asc",
    rowsComplete: true,
    sectioning: { kind: "bucket" },
    options: undefined,
    ...over,
  };
  render(
    <PluginProvider plugins={[plugin]}>
      <ListView {...(props as DataViewRenderProps<unknown>)} />
    </PluginProvider>,
  );
  return { changes };
}

/** What the list draws, top to bottom: rows by key, fold rows as `[value]`. */
const drawn = (): string[] =>
  [...document.querySelectorAll("[data-row-key], [data-fold-row]")].map((el) =>
    el.hasAttribute("data-fold-row")
      ? `[${el.getAttribute("data-fold-row")}]`
      : el.getAttribute("data-row-key")!,
  );

afterEach(cleanup);

describe("data-view list: fold by a field", () => {
  it("draws one closed fold row per value at its first row; rows with no value stay", () => {
    renderList();
    expect(drawn()).toEqual(["[code]", "b", "[news]"]);
    const code = document.querySelector('[data-fold-row="code"]')!;
    expect(code.textContent).toContain("code");
    // a, c, e
    expect(code.textContent).toContain("3");
    expect(code.getAttribute("aria-expanded")).toBe("false");
    // Closed, it stands for its first member on screen (a paged read's
    // viewport measures `[data-row-key]`).
    expect(code.getAttribute("data-row-key")).toBe("a");
    // …and for every other member it counts, so their pages stay held too
    // (an older member's page released would take it out of the fold row).
    expect(JSON.parse(code.getAttribute(HELD_ROW_KEYS_ATTR)!)).toEqual([
      "c",
      "e",
    ]);
  });

  it("open, it holds no member's key: each member draws its own", () => {
    renderList({ expanded: { [foldGroupExpandKey("bundle", "code")]: true } });
    const code = document.querySelector('[data-fold-row="code"]')!;
    expect(code.hasAttribute("data-row-key")).toBe(false);
    expect(code.hasAttribute(HELD_ROW_KEYS_ATTR)).toBe(false);
  });

  it("a press writes the fold row's own expand key", () => {
    const { changes } = renderList();
    fireEvent.click(document.querySelector('[data-fold-row="code"]')!);
    expect(changes).toEqual([
      [{ id: foldGroupExpandKey("bundle", "code"), expanded: true }],
    ]);
  });

  it("open, it draws its members beneath it, in the view's order", () => {
    renderList({ expanded: { [foldGroupExpandKey("bundle", "code")]: true } });
    expect(drawn()).toEqual(["[code]", "a", "c", "e", "b", "[news]"]);
  });

  it("a selected member opens its fold row", () => {
    renderList({ selectedRowId: "d" });
    expect(drawn()).toEqual(["[code]", "b", "[news]", "d"]);
  });

  it("draws the surface's summary, and offers Open as a view while the read can grow", () => {
    const opened: DataViewFoldGroup[] = [];
    renderList({
      rowsComplete: false,
      expanded: { [foldGroupExpandKey("bundle", "news")]: true },
      foldBy: {
        renderSummary: (g) => `from ${g.rows.map((r) => r.id).join("+")}`,
        openAsView: (g) => opened.push(g as DataViewFoldGroup),
      },
    });
    expect(screen.getByText("from a+c+e")).toBeTruthy();
    // A lower bound while more rows may load.
    expect(
      document.querySelector('[data-fold-row="code"]')!.textContent,
    ).toContain("3+");
    fireEvent.click(screen.getByText("Open news as a view"));
    expect(opened.map((g) => g.valueKey)).toEqual(["news"]);
  });

  it("no Open as a view once every row is loaded", () => {
    renderList({
      expanded: { [foldGroupExpandKey("bundle", "news")]: true },
      foldBy: { openAsView: () => {} },
    });
    expect(screen.queryByText("Open news as a view")).toBeNull();
  });

  it("draws the surface's actions on the fold row, each pressed apart from the row", () => {
    const acted: string[] = [];
    const { changes } = renderList({
      foldBy: {
        renderActions: (g) =>
          g.valueKey === "news" ? null : (
            <button
              type="button"
              onClick={() => acted.push(g.rows.map((r) => r.id).join("+"))}
            >
              Done all
            </button>
          ),
      },
    });
    // A hover cluster mounts once its row is reached (row-actions).
    for (const row of document.querySelectorAll("[data-fold-row]"))
      fireEvent.pointerOver(row);
    // One per group that offers it: news offers none.
    expect(screen.getAllByText("Done all")).toHaveLength(1);
    fireEvent.click(screen.getByText("Done all"));
    expect(acted).toEqual(["a+c+e"]);
    // The action is no press on the row: nothing opened.
    expect(changes).toEqual([]);
  });
});
