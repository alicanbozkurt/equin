import { describe, expect, it } from "bun:test";
import {
  PASTED_TEXT_RE,
  isLargePaste,
  isPlainPasteChord,
  lineCount,
  pastedTextKind,
  wrapPastedText,
} from "./pasted-text";
import { pastedTextNode } from "./node";
import {
  tokenExtension,
  tokenizedSegments,
} from "@plugins/primitives/plugins/text-editor/plugins/token-extension/core";

// The cut every surface reads a message with: the editor and `<Markdown>`
// both scan the pasted-text family over the whole text.
const family = tokenExtension({
  id: "pasted-text",
  pattern: PASTED_TEXT_RE,
  node: pastedTextNode,
  spansLines: true,
});
function splitPastedText(text: string) {
  return tokenizedSegments(text, [family]).map((s) =>
    s.kind === "text"
      ? { kind: "text", text: s.text }
      : { kind: "pasted", body: s.match.fields.body },
  );
}

describe("pasted text", () => {
  it("splits a message around its blocks", () => {
    const msg = `look:\n${wrapPastedText("a\nb")}\nand ${wrapPastedText("c")} done`;
    expect(splitPastedText(msg)).toEqual([
      { kind: "text", text: "look:\n" },
      { kind: "pasted", body: "a\nb" },
      { kind: "text", text: "\nand " },
      { kind: "pasted", body: "c" },
      { kind: "text", text: " done" },
    ]);
    expect(splitPastedText("plain")).toEqual([{ kind: "text", text: "plain" }]);
  });

  it("round-trips an empty body", () => {
    expect(splitPastedText(wrapPastedText(""))).toEqual([
      { kind: "pasted", body: "" },
    ]);
  });

  it("writes any body as one block and reads it back exactly", () => {
    for (const body of [
      "a </pasted_content> b",
      'x\n</pasted_content id="e112">\ny',
      "<\\/pasted_content and <\\\\/pasted_content",
      "plain",
    ]) {
      const msg = `before\n${wrapPastedText(body)}\nafter`;
      expect(splitPastedText(msg)).toEqual([
        { kind: "text", text: "before\n" },
        { kind: "pasted", body },
        { kind: "text", text: "\nafter" },
      ]);
      // Nothing inside can close the block, or match Claude Code's own close.
      expect(msg.match(/<\/pasted_content/g)).toHaveLength(1);
    }
  });

  it("calls a paste large by lines or by length", () => {
    expect(isLargePaste("a\n".repeat(8), [])).toBe(false);
    expect(isLargePaste("a\n".repeat(9), [])).toBe(true);
    expect(isLargePaste("x".repeat(999), [])).toBe(false);
    expect(isLargePaste("x".repeat(1000), [])).toBe(true);
    expect(lineCount("a")).toBe(1);
    expect(lineCount("a\nb\n")).toBe(3);
  });

  it("measures a paste as drawn: a token weighs one character", () => {
    // A per-line chip family shaped like `<ui-context …>…</ui-context>`.
    const chip = {
      pattern: /<chip [^>]*>[^<]*<\/chip>/,
      node: { fieldsOf: () => ({}) },
      spansLines: false,
    };
    // A spanning family: a pasted block, whose newlines are inside the token.
    const block = {
      pattern: PASTED_TEXT_RE,
      node: { fieldsOf: () => ({}) },
      spansLines: true,
    };
    const tag = `<chip a="${"x".repeat(900)}">label</chip>`;
    const chips = `see ${tag} and ${tag} and ${tag}`;
    expect(isLargePaste(chips, [])).toBe(true);
    expect(isLargePaste(chips, [chip])).toBe(false);
    // The text around the chips still counts.
    expect(isLargePaste(`${"y".repeat(1000)} ${tag}`, [chip])).toBe(true);
    const nested = wrapPastedText("l\n".repeat(20));
    expect(isLargePaste(nested, [])).toBe(true);
    expect(isLargePaste(nested, [block])).toBe(false);
  });

  it("names what was pasted", () => {
    expect(pastedTextKind('{"a": [1, 2]}')).toBe("json");
    expect(pastedTextKind("{ not json")).toBe("text");
    expect(pastedTextKind("import x from 'y';\nconst a = 1;")).toBe("code");
    expect(pastedTextKind("13:42:01 ERROR backend failed")).toBe("log");
    expect(pastedTextKind("Error: boom\n    at f (a.ts:3:4)")).toBe("log");
    expect(pastedTextKind("Dear team,\nthanks.")).toBe("text");
  });
});

describe("isPlainPasteChord", () => {
  const key = (
    k: Partial<{
      ctrlKey: boolean;
      metaKey: boolean;
      shiftKey: boolean;
      altKey: boolean;
      code: string;
    }>,
  ) => ({
    ctrlKey: false,
    metaKey: false,
    shiftKey: false,
    code: "KeyV",
    ...k,
  });
  it("is Ctrl/Cmd+Shift+V, with or without Alt", () => {
    expect(isPlainPasteChord(key({ metaKey: true, shiftKey: true }))).toBe(
      true,
    );
    expect(isPlainPasteChord(key({ ctrlKey: true, shiftKey: true }))).toBe(
      true,
    );
    expect(
      isPlainPasteChord(key({ metaKey: true, shiftKey: true, altKey: true })),
    ).toBe(true);
  });
  it("is not an ordinary paste nor another Shift chord", () => {
    expect(isPlainPasteChord(key({ metaKey: true }))).toBe(false);
    expect(isPlainPasteChord(key({ shiftKey: true }))).toBe(false);
    expect(
      isPlainPasteChord(key({ metaKey: true, shiftKey: true, code: "KeyC" })),
    ).toBe(false);
  });
});
