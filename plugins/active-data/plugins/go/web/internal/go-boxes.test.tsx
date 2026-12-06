import { describe, expect, it } from "bun:test";
import { createEditor } from "lexical";
import { renderToStaticMarkup } from "react-dom/server";
import { setBoxCloses, useClosesBox } from "./go-boxes";

// A static render to HTML (react-dom/server, never hydrated) reads the store
// as it stands.
describe("useClosesBox under a server render", () => {
  function Probe({ editor }: { editor: ReturnType<typeof createEditor> }) {
    return <i>{useClosesBox(editor, "close-1") ? "box" : "inline"}</i>;
  }

  it("reads inline before any box is published", () => {
    expect(renderToStaticMarkup(<Probe editor={createEditor()} />)).toBe(
      "<i>inline</i>",
    );
  });

  it("reads the boxes the store holds", () => {
    const editor = createEditor();
    setBoxCloses(editor, new Set(["close-1"]));
    expect(renderToStaticMarkup(<Probe editor={editor} />)).toBe("<i>box</i>");
  });
});
