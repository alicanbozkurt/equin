import { describe, expect, it } from "bun:test";

import { defineTokenGroup } from "./define-token-group";
import { renderSubThemeBlock, renderThemeGroupBlock } from "./paint";
import { defineSubTheme } from "./sub-theme";
import { NEUTRAL_COLOR_ADJUSTMENT } from "./theme";

const sizes = defineTokenGroup("touch-sizes-test", {
  height: { default: "2rem", touchMin: "2.5rem" },
  inset: { default: "initial", touchMin: "1rem" },
  gap: { default: "0.25rem" },
});

const values = (height: string, inset = "initial") => ({
  light: { height, gap: "0.25rem", inset },
  dark: { height, gap: "0.25rem", inset },
});

describe("touch floors", () => {
  it("raises a token to its floor, !important, under the touch condition", () => {
    const css = renderThemeGroupBlock(
      sizes,
      values("1.75rem"),
      NEUTRAL_COLOR_ADJUSTMENT,
    );
    expect(css).toContain("--height: 1.75rem;");
    expect(css).toContain("@media (hover: none) and (pointer: coarse)");
    expect(css).toContain('[data-touch-mode="on"]');
    expect(css).toContain('[data-touch-mode="off"]');
    expect(css).toContain("--height: max(1.75rem, 2.5rem) !important;");
    // A token without a touch value keeps its theme value on touch.
    expect(css).not.toContain("--gap: 0.25rem !important");
  });

  it("repeats it on a scoped block, so an app's own value is overridden too", () => {
    const css = renderThemeGroupBlock(
      sizes,
      values("1.75rem"),
      NEUTRAL_COLOR_ADJUSTMENT,
      "app:x",
    );
    expect(css).toContain(
      ':where([data-theme-scope="app:x"]):where([data-touch-mode="on"]',
    );
    expect(css).toContain("--height: max(1.75rem, 2.5rem) !important;");
  });

  it("keeps a theme's value above the floor (never shrinks it)", () => {
    const css = renderThemeGroupBlock(
      sizes,
      values("4.5rem"),
      NEUTRAL_COLOR_ADJUSTMENT,
    );
    expect(css).toContain("--height: max(4.5rem, 2.5rem) !important;");
  });

  it("paints the floor alone over an unset (keyword) value", () => {
    const css = renderThemeGroupBlock(
      sizes,
      values("2rem", "initial"),
      NEUTRAL_COLOR_ADJUSTMENT,
    );
    expect(css).toContain("--inset: 1rem !important;");
    expect(css).not.toContain("max(initial");
  });

  it("covers only the tokens a sparse block declares", () => {
    const sub = defineSubTheme({
      id: "touch-gap-only",
      label: "Gap only",
      fragments: [
        sizes.fragment({ light: { gap: "1rem" }, dark: { gap: "1rem" } }),
      ],
    });
    const css = renderSubThemeBlock(sizes, sub.fragments[0]!, sub);
    expect(css).not.toContain("!important");
  });

  it("paints nothing extra for a group with no touch floors", () => {
    const plain = defineTokenGroup("touch-plain-test", {
      gap: { default: "0.25rem" },
    });
    const css = renderThemeGroupBlock(
      plain,
      { light: { gap: "1px" }, dark: { gap: "1px" } },
      NEUTRAL_COLOR_ADJUSTMENT,
    );
    expect(css).not.toContain("pointer: coarse");
  });
});
