import { describe, expect, test } from "bun:test";
import { both } from "@plugins/ui/plugins/theme-engine/core";
import { shadowGroup } from "./group";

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
