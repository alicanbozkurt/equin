import { describe, expect, test } from "vitest";
import type { TokenFamily } from "@plugins/primitives/plugins/text-editor/plugins/token-extension/web";
import { buildSegments, maskCode } from "../internal/segment-active-data";

const Go = () => null;
const contribs = [
  { display: "block", tag: "go", inline: Go, component: Go },
] as unknown as Parameters<typeof buildSegments>[1];

describe("maskCode", () => {
  test("blanks code spans and fences, keeping length and line breaks", () => {
    const text = "a `</go>` b\n```\n<go>\n```\nc";
    const masked = maskCode(text);
    expect(masked).toHaveLength(text.length);
    expect(masked).toBe("a         b\n   \n    \n   \nc");
  });
});

describe("buildSegments", () => {
  test("a close tag written as code does not end the block", () => {
    const text = [
      "Which?",
      "",
      "<go>",
      "- [ ] Drop the `<go>` marker",
      "- [ ] Keep the stray `</go>`",
      "</go>",
    ].join("\n");
    const segments = buildSegments(text, contribs);
    expect(segments.map((s) => s.type)).toEqual(["markdown", "block"]);
    expect(segments[1]).toMatchObject({
      content: "- [ ] Drop the `<go>` marker\n- [ ] Keep the stray `</go>`",
    });
  });

  test("a quoted attribute value may hold `>`", () => {
    const segments = buildSegments(
      '<go path="a > b">\n- [ ] x\n</go>',
      contribs,
    );
    expect(segments).toMatchObject([
      { type: "block", attrs: { path: "a > b" }, content: "- [ ] x" },
    ]);
  });

  test("a tag inside a fenced block stays markdown", () => {
    const text = "```\n<go>\n- [ ] x\n</go>\n```";
    expect(buildSegments(text, contribs)).toEqual([
      { type: "markdown", text, start: 0 },
    ]);
  });

  test("one line in block form is a block; on the open tag's line it is inline", () => {
    expect(
      buildSegments("<go>\n- [ ] Only one\n</go>", contribs).map((s) => s.type),
    ).toEqual(["block"]);
    expect(
      buildSegments("<go>\n- [x] Only one</go>", contribs).map((s) => s.type),
    ).toEqual(["block"]);
    expect(buildSegments("<go>Implement it</go>", contribs)).toEqual([
      { type: "markdown", text: "<go>Implement it</go>", start: 0 },
    ]);
  });

  test("block form opened at the end of a prose line is a block after that prose", () => {
    const text = [
      "Want me to file any of these? <go>",
      "- [x] A",
      "- [ ] B",
      "</go>",
    ].join("\n");
    expect(buildSegments(text, contribs)).toMatchObject([
      { type: "markdown", text: "Want me to file any of these? " },
      { type: "block", tag: "go", content: "- [x] A\n- [ ] B" },
    ]);
  });

  test("in the user's voice a tag with an echo is an echo, any other is text", () => {
    const echo = () => null;
    const withEcho = contribs.map((c) => (c.tag === "go" ? { ...c, echo } : c));
    const block = "Picked:\n<go>\n- [x] A\n</go>";
    expect(buildSegments(block, withEcho, "user")).toMatchObject([
      { type: "markdown", text: "Picked:\n", start: 0 },
      { type: "echo", tag: "go", component: echo, content: "- [x] A" },
    ]);
    // Without an echo the user's tag stays the characters typed.
    expect(buildSegments(block, contribs, "user")).toEqual([
      { type: "markdown", text: block, start: 0 },
    ]);
  });

  test("a tag inside a spanning token (a pasted reply) is not a tag", () => {
    const family = {
      extension: {
        id: "pasted",
        pattern: /<pasted>\n([\s\S]*?)\n<\/pasted>/,
        spansLines: true,
        node: { fieldsOf: () => ({}) },
      },
      read: { kind: "markup", reason: "test" },
    } as unknown as TokenFamily;
    const text = "<pasted>\n<go>\n- [ ] x\n</go>\n</pasted>";
    expect(buildSegments(text, contribs, "agent", [family])).toEqual([
      { type: "markdown", text, start: 0 },
    ]);
  });

  test("a self-closing tag is a block with no body, never paired with a later close", () => {
    const segments = buildSegments(
      'a\n<go x="1"/> <go>\n- [ ] y\n</go>',
      contribs,
    );
    expect(segments).toMatchObject([
      { type: "markdown", text: "a\n" },
      { type: "block", tag: "go", attrs: { x: "1" }, content: "" },
      { type: "block", tag: "go", content: "- [ ] y" },
    ]);
  });
});
