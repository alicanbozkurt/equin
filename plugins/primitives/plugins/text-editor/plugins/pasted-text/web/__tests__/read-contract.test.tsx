import { describe, expect, test } from "vitest";
import {
  renderMarkdownNow,
  tokenElementsIn,
} from "@plugins/primitives/plugins/markdown/web/testing";
import "../internal/register";
import { wrapPastedText } from "../../core/pasted-text";

// The read half of the pasted block: `<Markdown>` draws it as the one block
// the editor draws, even with blank lines and markdown inside, and never
// inside a paragraph.
describe("a pasted block reads in <Markdown> as the editor draws it", () => {
  test.each([
    ["at a line start", `${wrapPastedText("a\n\n# b\n- c")}\nafter`],
    ["mid-line", `look: ${wrapPastedText("x\n\ny")} done`],
  ])("%s", (_label, source) => {
    const { container } = renderMarkdownNow(source);
    const blocks = tokenElementsIn(container, "pasted-text");
    expect(blocks).toHaveLength(1);
    expect(blocks[0]!.closest("p")).toBeNull();
    expect(container.querySelector("h1, li")).toBeNull();
  });
});
