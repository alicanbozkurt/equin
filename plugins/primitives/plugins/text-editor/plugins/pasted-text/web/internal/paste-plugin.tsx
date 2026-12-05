import { useEffect } from "react";
import {
  $getSelection,
  $isEventFromEmbeddedInput,
  $isRangeSelection,
  COMMAND_PRIORITY_NORMAL,
  PASTE_COMMAND,
} from "lexical";
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import { clipboardEventOf } from "@plugins/primitives/plugins/text-editor/plugins/clipboard-event/core";
import { useLatestRef } from "@plugins/primitives/plugins/latest-ref/web";
import type { TextEditorPluginProps } from "@plugins/primitives/plugins/text-editor/web";
import { isLargePaste, isPlainPasteChord } from "../../core";
import { $createPastedTextNode } from "./pasted-text-node";

/** Lexical's own clipboard flavor: a copy out of an editor, nodes already built. */
const LEXICAL_MIME = "application/x-lexical-editor";

/**
 * A large text paste becomes a pasted block at the caret instead of a wall of
 * text in the draft. It declines — leaving the paste to the next handler — for:
 *
 * - files (the attachment upload owns those, at the same priority),
 * - a copy out of an editor (its nodes, a block included, are rebuilt as they were),
 * - a paste inside an embedded input (a block's own textarea),
 * - a paste-as-plain-text (Ctrl/Cmd+Shift+V, ⌥⇧⌘V): the user asked for the
 *   text itself, so it lands as typed text (Lexical's plain-text paste).
 * - text below the size bounds (`isLargePaste`), measured as drawn: its
 *   tokens (a `<ui-context>` chip) count as one character each, so a
 *   selection carrying chips falls through to `TokenPastePlugin` and pastes
 *   as chips.
 */
export function PastedTextPastePlugin({ extensions }: TextEditorPluginProps) {
  const [editor] = useLexicalComposerContext();
  const extensionsRef = useLatestRef(extensions);
  useEffect(() => {
    // The `paste` event cannot say it was a paste-as-plain-text: the
    // KEYSTROKE does. The chord's keydown arms, and the paste it dispatches
    // (inside the keydown's default action, before the key's release) reads
    // it; any other keydown or the release disarms, so no later paste sees it.
    let plainChord = false;
    const onKeyDown = (e: KeyboardEvent) => {
      plainChord = isPlainPasteChord(e);
    };
    const onKeyUp = () => {
      plainChord = false;
    };
    const unregisterRoot = editor.registerRootListener((root, prevRoot) => {
      prevRoot?.removeEventListener("keydown", onKeyDown, true);
      prevRoot?.removeEventListener("keyup", onKeyUp, true);
      root?.addEventListener("keydown", onKeyDown, true);
      root?.addEventListener("keyup", onKeyUp, true);
    });
    const unregisterPaste = editor.registerCommand(
        PASTE_COMMAND,
        (event) => {
          if ($isEventFromEmbeddedInput(event)) return false;
        if (plainChord) {
          plainChord = false;
          return false;
        }
          const data = clipboardEventOf(event)?.clipboardData ?? null;
          if (!data || data.files.length > 0) return false;
          if (Array.from(data.types).includes(LEXICAL_MIME)) return false;
          const text = data.getData("text/plain").replace(/\r\n?/g, "\n");
          if (!isLargePaste(text, extensionsRef.current)) return false;
          const selection = $getSelection();
          if (!$isRangeSelection(selection)) return false;
          event.preventDefault();
          selection.insertNodes([$createPastedTextNode(text)]);
          return true;
        },
        COMMAND_PRIORITY_NORMAL,
    );
    return () => {
      unregisterPaste();
      unregisterRoot();
    };
  }, [editor, extensionsRef]);
  return null;
}
