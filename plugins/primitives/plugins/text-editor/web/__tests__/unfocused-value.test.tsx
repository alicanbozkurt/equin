import { describe, it, expect, afterEach } from "vitest";
import { act, cleanup, render, waitFor } from "@testing-library/react";
import { useRef } from "react";
import { $getRoot, $getSelection, type LexicalEditor } from "lexical";
import { PluginProvider } from "@plugins/framework/plugins/web-sdk/core";
import { transient } from "@plugins/primitives/plugins/kept-state/core";
import { TextEditor } from "../components/text-editor-impl";

afterEach(cleanup);

/** The Lexical editor behind the one editable on the page. */
function editorOf(container: HTMLElement): LexicalEditor {
  const root = container.querySelector<HTMLElement>("[contenteditable]");
  const editor = (root as { __lexicalEditor?: LexicalEditor } | null)
    ?.__lexicalEditor;
  if (editor === undefined) throw new Error("no Lexical editor mounted");
  return editor;
}

function Host({
  value,
  onChange,
  onInsert,
}: {
  value: string;
  onChange: (md: string) => void;
  onInsert: (insert: (text: string) => void) => void;
}) {
  const insertRef = useRef<((text: string) => void) | null>(null);
  return (
    <>
      <input aria-label="elsewhere" />
      <TextEditor
        keep={transient("test")}
        value={value}
        onChange={onChange}
        insertRef={insertRef}
      />
      <button type="button" onClick={() => onInsert(insertRef.current!)}>
        insert
      </button>
    </>
  );
}

/**
 * An editor that is handed its text while the user is elsewhere (a thread's
 * composer appearing beside the field being typed in, a restored draft) must
 * leave the focus where it is: a caret left in its state was written to the
 * DOM by its next update, and a DOM selection in a contenteditable focuses it
 * — scrolling every ancestor to it.
 */
describe("a value applied to an unfocused editor", () => {
  // jsdom does not focus a contenteditable when a DOM selection is written
  // into it, so the invariant is tested where it lives: no caret in the
  // state, hence nothing for a later update to write.
  it("keeps no caret in its state", async () => {
    const { container, getByLabelText } = render(
      <PluginProvider plugins={[]}>
        <Host value="draft" onChange={() => {}} onInsert={() => {}} />
      </PluginProvider>,
    );
    getByLabelText("elsewhere").focus();
    const editor = editorOf(container);
    await waitFor(() =>
      expect(
        editor.getEditorState().read(() => $getRoot().getTextContent()),
      ).toBe("draft"),
    );
    expect(editor.getEditorState().read(() => $getSelection())).toBeNull();
  });

  it("still takes an insert at the end of its text", async () => {
    const seen: string[] = [];
    let insert: ((text: string) => void) | null = null;
    const { getByText } = render(
      <PluginProvider plugins={[]}>
        <Host
          value="draft"
          onChange={(md) => seen.push(md)}
          onInsert={(fn) => {
            insert = fn;
          }}
        />
      </PluginProvider>,
    );
    getByText("insert").click();
    await act(async () => {
      insert!(" more");
    });
    await waitFor(() => expect(seen.at(-1)).toBe("draft more"));
  });
});
