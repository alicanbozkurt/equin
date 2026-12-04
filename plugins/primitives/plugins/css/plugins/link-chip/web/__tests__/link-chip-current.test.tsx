import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { LinkChip } from "../internal/link-chip";

// A chip whose link's destination is already open here (a pane toggle's pane
// beside the text) reads as the selected one in a list of chips.

afterEach(cleanup);

const link = (current?: boolean) => ({
  open: vi.fn(),
  href: () => "/x",
  ...(current === undefined ? {} : { current }),
});

describe("LinkChip current", () => {
  it("marks a current link with aria-current and the current paint", () => {
    render(<LinkChip activation={link(true)}>Open</LinkChip>);
    const chip = screen.getByRole("button", { name: "Open" });
    expect(chip.getAttribute("aria-current")).toBe("true");
    expect(chip.classList.contains("border-primary")).toBe(true);
    expect(chip.classList.contains("bg-muted")).toBe(false);
  });

  it("leaves a link that is not current, or a plain action, unmarked", () => {
    render(
      <>
        <LinkChip activation={link(false)}>A</LinkChip>
        <LinkChip activation={link()}>B</LinkChip>
        <LinkChip activation={() => undefined}>C</LinkChip>
      </>,
    );
    for (const name of ["A", "B", "C"]) {
      const chip = screen.getByRole("button", { name });
      expect(chip.getAttribute("aria-current")).toBeNull();
      expect(chip.classList.contains("bg-muted")).toBe(true);
    }
  });
});
