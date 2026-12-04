import { describe, expect, test } from "bun:test";
import { plainTextToForest } from "./plain-text";
import type { BlockHandle } from "./define-block";

const paragraph = (text: string) => ({
  type: "text",
  data: { text: text === "" ? [] : [{ text }] },
  expanded: true,
  children: [],
});

describe("plainTextToForest", () => {
  // Only `defaultText` (and `empty`, absent here) is read.
  const handles = [
    { type: "text", defaultText: true },
    { type: "heading", defaultText: false },
  ] as unknown as BlockHandle<unknown>[];

  test("one line is one plain paragraph", () => {
    expect(plainTextToForest("ccccc", handles)).toEqual([paragraph("ccccc")]);
  });

  test("markup stays literal", () => {
    expect(plainTextToForest("# Title\n- **a**", handles)).toEqual([
      paragraph("# Title"),
      paragraph("- **a**"),
    ]);
  });

  test("a blank line is an empty paragraph; a final newline opens none", () => {
    expect(plainTextToForest("a\r\n\nb\n", handles)).toEqual([
      paragraph("a"),
      paragraph(""),
      paragraph("b"),
    ]);
  });

  test("empty text is no forest", () => {
    expect(plainTextToForest("", handles)).toEqual([]);
  });
});
