import { describe, it, expect, afterEach } from "vitest";
import { cleanup, render } from "@testing-library/react";
import {
  Loading,
  type LoadingVariant,
} from "@plugins/primitives/plugins/loading/web";

afterEach(cleanup);

// The list-shaped variants: the ones a sidebar region draws for a loading list.
const LIST_SHAPED: LoadingVariant[] = ["text", "spinner", "rows", "cards"];

describe("Loading in an app sidebar's icon rail", () => {
  it.each(LIST_SHAPED)("%s carries exactly one rail cell", (variant) => {
    // A region loading through this primitive is never drawn as nothing in
    // the rail (only rail cells are drawn there): its cell is the spinner.
    const { container } = render(
      <Loading variant={variant} label="Loading x" />,
    );
    const cells = container.querySelectorAll('[data-rail-cell="glyph"]');
    expect(cells).toHaveLength(1);
    expect(cells[0]!.querySelector("svg")).not.toBeNull();
  });

  it("block (the shimmer atom, sized by its caller) carries none", () => {
    const { container } = render(<Loading variant="block" />);
    expect(container.querySelectorAll("[data-rail-cell]")).toHaveLength(0);
  });
});
