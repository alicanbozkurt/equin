import { afterEach, describe, expect, it, vi } from "vitest";
import { Component, type ReactNode } from "react";
import { act, cleanup, render } from "@testing-library/react";
import { symbol } from "@plugins/ui/plugins/icons/core";
import {
  ActionRowMark,
  RowsOnlyItem,
  useActionForm,
} from "@plugins/primitives/plugins/action-presentation/plugins/action-form/web";
import { PanelActionRow } from "../index";

const copyIcon = symbol("content-copy");

afterEach(cleanup);

class Catch extends Component<
  { children: ReactNode },
  { error: Error | null }
> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  render() {
    return this.state.error ? (
      <p data-testid="caught">{this.state.error.message}</p>
    ) : (
      this.props.children
    );
  }
}

/** A widget offering the row rung: a row when asked, else a square. */
function RowAble({ label }: { label: string }) {
  const form = useActionForm({ shrinksTo: ["row"] });
  return form === "row" ? (
    <PanelActionRow icon={copyIcon} label={label} />
  ) : (
    <button type="button">{label}</button>
  );
}

/** A widget that never offers a row. */
function Square() {
  return <button type="button" aria-label="Square" />;
}

describe("RowsOnlyItem", () => {
  it("hands a widget that offered it the row form", () => {
    const { getByRole } = render(
      <RowsOnlyItem name="copy">
        <RowAble label="Copy" />
      </RowsOnlyItem>,
    );
    expect(getByRole("button", { name: /Copy/ }).textContent).toContain("Copy");
  });

  it("throws, naming the item, when it renders without offering a row", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { getByTestId } = render(
      <Catch>
        <RowsOnlyItem name="music">
          <Square />
        </RowsOnlyItem>
      </Catch>,
    );
    expect(getByTestId("caught").textContent).toContain('"music"');
  });

  it("lets an item that renders nothing be", () => {
    const { container } = render(
      <RowsOnlyItem name="empty">{null}</RowsOnlyItem>,
    );
    expect(container.textContent).toBe("");
  });

  it("throws when a widget that offered a row is replaced by one that does not", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { rerender, getByTestId } = render(
      <Catch>
        <RowsOnlyItem name="swap">
          <RowAble label="Copy" />
        </RowsOnlyItem>
      </Catch>,
    );
    await act(async () => {
      rerender(
        <Catch>
          <RowsOnlyItem name="swap">
            <Square />
          </RowsOnlyItem>
        </Catch>,
      );
    });
    expect(getByTestId("caught").textContent).toContain('"swap"');
  });
});

describe("PanelActionRow", () => {
  it("draws a live glyph, its detail and the host's mark on the row", () => {
    const { getByTestId, getByRole } = render(
      <ActionRowMark mark={<i data-testid="mark" />}>
        <PanelActionRow
          icon={<span data-testid="glyph" />}
          label="Now playing"
          detail={<span data-testid="detail">0:03</span>}
        />
      </ActionRowMark>,
    );
    const row = getByRole("button", { name: /Now playing/ });
    expect(row.contains(getByTestId("glyph"))).toBe(true);
    expect(row.contains(getByTestId("detail"))).toBe(true);
    expect(row.contains(getByTestId("mark"))).toBe(true);
  });
});
