import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { PaneChip } from "../internal/pane-chip";
import {
  Pane,
  defineRoute,
  paneTarget,
} from "@plugins/primitives/plugins/pane/web";
import { defineApp } from "@plugins/primitives/plugins/pane/core";
import { symbol } from "@plugins/ui/plugins/icons/core";

// Outside every surface the toggle has opened nothing: the chip is a plain,
// clickable link, not marked current.

const app = defineApp({
  id: "pane-chip-app",
  name: "PaneChip",
  basePath: "/pc",
  icon: symbol("science"),
});
const itemPane = Pane.define({
  route: defineRoute({ id: "pc-item", segment: "item/:itemId" }),
  app,
  useResolve: false,
  component: () => null,
});

afterEach(cleanup);

describe("PaneChip", () => {
  it("renders a link chip, not current when nothing is open", () => {
    render(
      <PaneChip target={paneTarget(itemPane, { itemId: "a" })}>Item</PaneChip>,
    );
    const chip = screen.getByRole("button", { name: "Item" });
    expect(chip.getAttribute("aria-current")).toBeNull();
  });
});
