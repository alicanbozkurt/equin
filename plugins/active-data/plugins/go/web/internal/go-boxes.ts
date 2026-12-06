import { useSyncExternalStore } from "react";
import type { LexicalEditor } from "lexical";

/**
 * Which of an editor's `<go>` regions are drawn as a box, by close marker: the
 * region plugin publishes them, a close marker reads whether it draws the
 * box's ✕ (on the rail of the box's last line) or an inline cap. Only WHICH
 * regions are boxes — never where: the box is drawn by the lines themselves
 * (`go-region-plugin.tsx`), so nothing here is measured.
 */
interface BoxStore {
  closes: ReadonlySet<string>;
  listeners: Set<() => void>;
}

const stores = new WeakMap<LexicalEditor, BoxStore>();

function storeOf(editor: LexicalEditor): BoxStore {
  let store = stores.get(editor);
  if (!store) {
    store = { closes: new Set(), listeners: new Set() };
    stores.set(editor, store);
  }
  return store;
}

/** Publishes the close markers of the regions drawn as a box. */
export function setBoxCloses(
  editor: LexicalEditor,
  closes: ReadonlySet<string>,
) {
  const store = storeOf(editor);
  const prev = store.closes;
  if (prev.size === closes.size && [...closes].every((k) => prev.has(k)))
    return;
  store.closes = closes;
  for (const listener of store.listeners) listener();
}

/** Whether the region `closeKey` closes is drawn as a box. */
export function useClosesBox(editor: LexicalEditor, closeKey: string): boolean {
  const store = storeOf(editor);
  const read = () => store.closes.has(closeKey);
  return useSyncExternalStore(
    (listener) => {
      store.listeners.add(listener);
      return () => store.listeners.delete(listener);
    },
    read,
    read,
  );
}
