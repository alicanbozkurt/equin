import { describe, expect, test } from "bun:test";
import { spacingDeclarations } from "./css-spacing";

describe("spacingDeclarations", () => {
  test("finds padding and margin declarations with their lines", () => {
    expect(
      spacingDeclarations(
        `.a {\n  padding: 4px;\n  color: red;\n}\n.b { margin-inline: auto; padding-top: 1px }`,
      ),
    ).toEqual([
      { line: 2, property: "padding" },
      { line: 5, property: "margin-inline" },
    ]);
  });

  test("ignores comments, gap, and names that merely contain the words", () => {
    expect(
      spacingDeclarations(
        `/* padding: 4px */\n.a { gap: 4px; scroll-padding: 2px; --my-padding: 1px; }`,
      ),
    ).toEqual([]);
  });
});
