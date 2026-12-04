import type { BlockHandle } from "./define-block";
import { defaultTextHandle } from "./markdown";
import type { SerializedBlock } from "./serialized-block";

/**
 * Text read as TEXT, never as markup: one plain paragraph (the composition's
 * `defaultText` type) per line, each line's characters kept verbatim — no
 * markdown prefix, inline mark or tag is interpreted.
 *
 * The forest of a paste-as-plain-text (Ctrl/Cmd+Shift+V): the user asked for
 * the copied characters without their formatting, so `# Title` stays the
 * eight characters it is, and a copied block forest arrives as the lines of
 * its `text/plain` flavour. A blank line is an empty paragraph (the text had a
 * line there); a final newline ends the last line rather than opening one.
 *
 * Empty when the text is empty or the composition ships no plain-paragraph
 * type — every paste door already declines on an empty forest, which lets the
 * native paste run.
 */
export function plainTextToForest(
  text: string,
  handles: BlockHandle<unknown>[],
): SerializedBlock[] {
  const paragraph = defaultTextHandle(handles);
  if (paragraph === undefined || text === "") return [];
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  if (lines.at(-1) === "") lines.pop();
  return lines.map((line) => ({
    type: paragraph.type,
    data: {
      ...(paragraph.empty?.() ?? {}),
      text: line === "" ? [] : [{ text: line }],
    },
    // A parsed forest is uniformly expanded ("a block is born expanded").
    expanded: true,
    children: [],
  }));
}
