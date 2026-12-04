import { describe, expect, test } from "bun:test";
import { both } from "@plugins/ui/plugins/theme-engine/core";
import { ringLayerOf } from "./ring-layer";
import { shadowGroup } from "./group";

describe("ringLayerOf", () => {
  test("finds a zero-blur spread layer", () => {
    expect(
      ringLayerOf(
        "0 0 0 1px color-mix(in oklab, #e0ad80 45%, transparent), 0 30px 70px -26px rgba(0, 0, 0, 0.9)",
      ),
    ).toBe("0 0 0 1px color-mix(in oklab, #e0ad80 45%, transparent)");
    expect(ringLayerOf("0 0 0 0.5px rgba(0,0,0,0.12)")).toBeDefined();
  });

  test("passes drops, hard offsets, inset lines and unresolved values", () => {
    expect(
      ringLayerOf("0 24px 60px -28px rgba(0, 0, 0, 0.85)"),
    ).toBeUndefined();
    expect(ringLayerOf("4px 4px 0px 0px oklch(0 0 0 / 1)")).toBeUndefined();
    expect(
      ringLayerOf("inset 0 0 0 1px rgb(255 255 255 / 0.04)"),
    ).toBeUndefined();
    expect(ringLayerOf("0 1px 3px 0px oklch(0 0 0 / 0.10)")).toBeUndefined();
    expect(ringLayerOf("var(--shadow-sm)")).toBeUndefined();
    expect(ringLayerOf("0 0 #0000")).toBeUndefined();
  });
});

describe("shadowGroup.fragment", () => {
  test("refuses a ring in a cover shadow, naming the hairline tokens", () => {
    expect(() =>
      shadowGroup.fragment(
        both({ "shadow-cover-hover": "0 0 0 1px red, 0 30px 70px -26px #000" }),
      ),
    ).toThrow(/coverRingHover/);
  });

  test("keeps a floating panel's edge stroke and a cover's drop", () => {
    const fragment = shadowGroup.fragment(
      both({
        "shadow-popover":
          "0 0 0 1px oklch(0 0 0 / 0.55), 0 12px 32px -8px #000",
        "shadow-cover": "0 24px 60px -28px rgba(0, 0, 0, 0.85)",
      }),
    );
    expect(fragment.groupId).toBe("shadow");
  });
});
