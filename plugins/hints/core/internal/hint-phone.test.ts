import { describe, expect, it } from "bun:test";
import { defineHintAnchor } from "./anchors";
import { defineHint } from "./declarations";

const anchor = defineHintAnchor("test.hint-touch");

describe("defineHint phone copy", () => {
  it("a hover tip carries its phone copy", () => {
    const hint = defineHint({
      id: "test.hover",
      anchor,
      title: "t",
      body: "Hover it.",
      actOn: "hover",
      phone: { body: "Tap it." },
    });
    expect(hint.phone?.body).toBe("Tap it.");
  });

  it("a hover tip without phone copy is refused by the type", () => {
    const def = () =>
      // @ts-expect-error — actOn "hover" requires `phone`.
      defineHint({
        id: "test.no-touch",
        anchor,
        title: "t",
        body: "b",
        actOn: "hover",
      });
    expect(def).not.toThrow();
  });

  it("a press tip may omit it", () => {
    const hint = defineHint({
      id: "test.press",
      anchor,
      title: "t",
      body: "b",
    });
    expect(hint.phone).toBeUndefined();
  });
});
