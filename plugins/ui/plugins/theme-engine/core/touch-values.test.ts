import { describe, expect, it } from "bun:test";

import { defineTokenGroup } from "./define-token-group";
import { renderSubThemeBlock, renderThemeGroupBlock } from "./paint";
import { defineSubTheme } from "./sub-theme";
import { NEUTRAL_COLOR_ADJUSTMENT } from "./theme";

const sizes = defineTokenGroup("touch-sizes-test", {
  height: { default: "2rem", touch: "2.5rem" },
  gap: { default: "0.25rem" },
});

const values = (height: string) => ({
  light: { height, gap: "0.25rem" },
  dark: { height, gap: "0.25rem" },
});

describe("touch token values", () => {
  it("paints a token's touch value, !important, under the touch condition", () => {
    const css = renderThemeGroupBlock(
      sizes,
      values("1.75rem"),
      NEUTRAL_COLOR_ADJUSTMENT,
    );
    expect(css).toContain("--height: 1.75rem;");
    expect(css).toContain("@media (hover: none) and (pointer: coarse)");
    expect(css).toContain('[data-touch-mode="on"]');
    expect(css).toContain('[data-touch-mode="off"]');
    expect(css).toContain("--height: 2.5rem !important;");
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
    expect(css).toContain("--height: 2.5rem !important;");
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

  it("paints nothing extra for a group with no touch values", () => {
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
