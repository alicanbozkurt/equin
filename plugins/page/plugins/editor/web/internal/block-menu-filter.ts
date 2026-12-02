/** The character that opens the block menu from the keyboard. */
export const BLOCK_MENU_TRIGGER = "/";

/**
 * What a `+` draft's menu filters by: the text before the caret, minus ONE
 * leading `/`. The draft already IS the slash menu, opened by the button
 * instead of the key — so a `/` typed into it out of habit is that same
 * trigger, never a filter letter (`/p` filters by `p`, as the `/` flow does).
 * Without this, `/p` matched no block type and the open menu vanished.
 * The commit still strips every character before the caret, the `/` included.
 */
export function draftMenuFilter(textBeforeCaret: string): string {
  return textBeforeCaret.startsWith(BLOCK_MENU_TRIGGER)
    ? textBeforeCaret.slice(BLOCK_MENU_TRIGGER.length)
    : textBeforeCaret;
}
