import { useEffect } from "react";

/**
 * Which paste events the user asked to land as PLAIN TEXT (Ctrl/Cmd+Shift+V,
 * and macOS's ⌥⇧⌘V "Paste and Match Style").
 *
 * The `paste` event itself cannot say so. Chromium's native paste-as-plain-text
 * hides every flavour but `text/plain`, but a Shift+V the browser does not map
 * to that command (Cmd+Shift+V on a Mac) is an ordinary paste carrying the
 * copied block forest — and either way an absent `BLOCKS_MIME` is not the
 * user's wish, only a missing flavour. So the KEYSTROKE states the wish: a
 * window capture listener arms on the Shift+V keydown, and the paste that
 * keystroke dispatches (synchronously, inside the keydown's default action) is
 * stamped before any handler sees it. The stamp is on the EVENT, never a flag
 * a later paste could read: the next keydown or the key's release disarms it.
 */
const plainPastes = new WeakSet<Event>();

/** Whether this paste event was issued as paste-as-plain-text. */
export function isPlainPaste(event: Event): boolean {
  return plainPastes.has(event);
}

function isPlainPasteChord(e: KeyboardEvent): boolean {
  return (e.ctrlKey || e.metaKey) && e.shiftKey && e.code === "KeyV";
}

const holders = new WeakMap<Window, { count: number; remove: () => void }>();

function install(win: Window): () => void {
  let armed = false;
  const onKeyDown = (e: KeyboardEvent) => {
    armed = isPlainPasteChord(e);
  };
  const onKeyUp = () => {
    armed = false;
  };
  const onPaste = (e: Event) => {
    if (!armed) return;
    armed = false;
    plainPastes.add(e);
  };
  win.addEventListener("keydown", onKeyDown, true);
  win.addEventListener("keyup", onKeyUp, true);
  win.addEventListener("paste", onPaste, true);
  return () => {
    win.removeEventListener("keydown", onKeyDown, true);
    win.removeEventListener("keyup", onKeyUp, true);
    win.removeEventListener("paste", onPaste, true);
  };
}

/** Keeps the plain-paste stamp installed on this window while mounted. */
export function usePlainPasteIntent(): void {
  useEffect(() => {
    const win = window;
    const held = holders.get(win);
    if (held) held.count++;
    else holders.set(win, { count: 1, remove: install(win) });
    return () => {
      const h = holders.get(win)!;
      if (--h.count > 0) return;
      h.remove();
      holders.delete(win);
    };
  }, []);
}
