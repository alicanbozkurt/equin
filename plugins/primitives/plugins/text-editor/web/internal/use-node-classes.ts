import { useEffect, useRef } from "react";
import type { EditorState, LexicalEditor, NodeKey } from "lexical";

/** The classes each node's element wears, by node key. */
export type NodeClasses = ReadonlyMap<NodeKey, readonly string[]>;

/**
 * Decorate the editor's own elements — a node's element, a paragraph (a line)
 * — with classes derived from the document, kept in step with every update:
 * the classes a node no longer earns are taken off, the new ones put on.
 *
 * This is how a plugin draws something ON the text (a tint, a box around some
 * lines, a rail on their edge): in the flow, on the elements that hold the
 * words, so it moves, scrolls and rewraps with them for free. Never paint it
 * from measured coordinates instead (a background layer or an absolutely
 * placed box at a `getBoundingClientRect` offset): such a picture is a second
 * copy of the layout, and it drifts from the text whenever the two are moved
 * by different hands — a compositor scroll, a rewrap, a font load. A box that
 * should span several lines spans their paragraphs: make the lines paragraphs
 * first (`$splitParagraphAtLineBreak`).
 *
 * `classesOf` runs inside a read of the editor state; it must be stable
 * (module-level or memoised) — it is registered once per editor.
 */
export function useNodeClasses(
  editor: LexicalEditor,
  classesOf: (state: EditorState) => NodeClasses,
): void {
  const worn = useRef<Array<[HTMLElement, readonly string[]]>>([]);
  useEffect(() => {
    const apply = (state: EditorState) => {
      for (const [el, classes] of worn.current) el.classList.remove(...classes);
      worn.current = [];
      for (const [key, classes] of classesOf(state)) {
        if (classes.length === 0) continue;
        const el = editor.getElementByKey(key);
        if (!el) continue;
        el.classList.add(...classes);
        worn.current.push([el, classes]);
      }
    };
    const offUpdate = editor.registerUpdateListener(({ editorState }) =>
      apply(editorState),
    );
    // A root mounted (or swapped) after the last update: its elements are new.
    const offRoot = editor.registerRootListener(() =>
      apply(editor.getEditorState()),
    );
    return () => {
      offUpdate();
      offRoot();
      for (const [el, classes] of worn.current) el.classList.remove(...classes);
      worn.current = [];
    };
  }, [editor, classesOf]);
}
