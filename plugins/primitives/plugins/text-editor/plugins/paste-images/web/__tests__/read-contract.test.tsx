import { describe, expect, test } from "vitest";
import {
  renderMarkdownNow,
  tokenElementsIn,
} from "@plugins/primitives/plugins/markdown/web/testing";
import "../internal/register";
import { attachmentFileMarkdown, attachmentMarkdown } from "../../core";

// The read half of the attachment families: what the editor draws as a
// thumbnail or a file chip, `<Markdown>` draws the same — one element, wherever
// the token sits in the markdown.
describe("attachments read in <Markdown> as the editor draws them", () => {
  const image = attachmentMarkdown("01J9ZQ3X7Y8K2M4N6P8R0T2V4W", "shot.png");
  const file = attachmentFileMarkdown(
    "01J9ZQ3X7Y8K2M4N6P8R0T2V4X",
    "notes.pdf",
  );

  test.each([
    ["an image at a line start", `${image} after`, "paste-image"],
    ["an image mid-line in bold", `see **this ${image}** now`, "paste-image"],
    ["a file", `attached ${file}`, "attached-file"],
  ])("%s", (_label, source, family) => {
    const { container } = renderMarkdownNow(source);
    expect(tokenElementsIn(container, family)).toHaveLength(1);
    expect(container.querySelector("img:not([src])")).toBeNull();
  });
});
