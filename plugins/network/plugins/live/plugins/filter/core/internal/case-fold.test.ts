import { describe, expect, it } from "bun:test";
import { foldCase, foldMapOf, foldRunsOf, pgLowerMap } from "./case-fold";

describe("case fold", () => {
  it("runs round-trip the map", () => {
    const map = pgLowerMap();
    expect(foldMapOf(foldRunsOf(map))).toEqual(new Map(map));
  });

  it("maps code point to code point, ASCII exactly A–Z", () => {
    for (const [cp, lower] of pgLowerMap()) {
      expect(cp < 128).toBe(cp >= 65 && cp <= 90);
      expect(lower).not.toBe(cp);
    }
    expect(foldCase("AbZ@[`")).toBe("abz@[`");
  });

  // `contains` lowers its LIKE pattern in SQL after escaping it, and escapes
  // its needle in memory after folding it: the same only while no character
  // folds into or out of the pattern's escapes.
  it("no mapping touches LIKE's escapes", () => {
    for (const ch of ["\\", "%", "_"]) {
      const cp = ch.codePointAt(0)!;
      expect(pgLowerMap().has(cp)).toBe(false);
      expect([...pgLowerMap().values()]).not.toContain(cp);
    }
  });

  it("astral characters fold and pass through", () => {
    expect(foldCase("\u{10400}x\u{1F600}")).toBe("\u{10428}x\u{1F600}");
  });
});
