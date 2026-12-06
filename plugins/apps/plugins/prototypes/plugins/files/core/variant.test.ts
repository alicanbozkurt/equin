import { describe, expect, test } from "bun:test";
import { inlineBoundary } from "@plugins/ids/core";
import { protoIdKind } from "./id";
import {
  parsePrototypeQualifier,
  PROTOTYPE_QUALIFIER_PATTERN,
  parseVariantQuery,
  picksOfVariantParam,
  VARIANT_QUERY_PATTERN,
  variantParam,
} from "./variant";

describe("written variant", () => {
  test("parses choices and colors, lowercasing a hex", () => {
    expect(parseVariantQuery("?pane=floating&accent=#10B981")).toEqual({
      pane: "floating",
      accent: "#10b981",
    });
  });
  test("the pattern stops at the variant's end", () => {
    const m = VARIANT_QUERY_PATTERN.exec("see ?pane=floating&x. next");
    expect(m?.[0]).toBe("?pane=floating");
  });
  test("leaves out the reserved cache-bust", () => {
    expect(parseVariantQuery("?v=3&pane=flush")).toEqual({ pane: "flush" });
  });
  test("throws on text that is not one", () => {
    expect(() => parseVariantQuery("?pane")).toThrow();
  });
});

describe("variant param", () => {
  test("round-trips picks", () => {
    const picks = { pane: "floating", accent: "#10b981" };
    const param = variantParam(picks);
    expect(param).toBe("pane.floating~accent.#10b981");
    expect(picksOfVariantParam(param)).toEqual(picks);
  });
  test("no picks is `defaults`, distinct from an absent key", () => {
    expect(variantParam({})).toBe("defaults");
    expect(picksOfVariantParam("defaults")).toEqual({});
  });
  test("drops what is not a pick", () => {
    expect(picksOfVariantParam("pane.floating~bad~V.x~v.1")).toEqual({
      pane: "floating",
    });
  });
});

describe("written qualifier (variant and/or scene)", () => {
  const ID = "proto-1795656296-rtsmk5";
  // The chip's own composition (`idChipPattern`): the id, then optionally
  // the qualifier, under the inline boundary.
  const chip = inlineBoundary(
    new RegExp(
      `(?:${protoIdKind.pattern.source})(?:${PROTOTYPE_QUALIFIER_PATTERN.source})?`,
    ),
  );
  const tokens = (text: string) => [...text.matchAll(chip)].map((m) => m[0]);

  test("a scene alone, a variant alone, both", () => {
    expect(tokens(`see ${ID}#bcc-warning.`)).toEqual([`${ID}#bcc-warning`]);
    expect(tokens(`see ${ID}?pane=floating, then`)).toEqual([
      `${ID}?pane=floating`,
    ]);
    expect(tokens(`see ${ID}?accent=#10b981#bcc-warning`)).toEqual([
      `${ID}?accent=#10b981#bcc-warning`,
    ]);
  });
  test("a raw undeclared fragment is not a scene: the chip is the id alone", () => {
    expect(tokens(`${ID}#m=q6&reply=all`)).toEqual([ID]);
    expect(tokens(`${ID}?pane=flush#m=q6`)).toEqual([`${ID}?pane=flush`]);
    expect(tokens(`${ID}#/apps/integration`)).toEqual([ID]);
  });
  test("parses into picks and scene", () => {
    expect(parsePrototypeQualifier("")).toEqual({
      picks: {},
      scene: undefined,
    });
    expect(parsePrototypeQualifier("#bcc-warning")).toEqual({
      picks: {},
      scene: "bcc-warning",
    });
    expect(parsePrototypeQualifier("?accent=#10B981")).toEqual({
      picks: { accent: "#10b981" },
      scene: undefined,
    });
    expect(parsePrototypeQualifier("?accent=#abcdef#compose")).toEqual({
      picks: { accent: "#abcdef" },
      scene: "compose",
    });
  });
  test("throws on text that is not one", () => {
    expect(() => parsePrototypeQualifier("#m=q6")).toThrow();
  });
});
