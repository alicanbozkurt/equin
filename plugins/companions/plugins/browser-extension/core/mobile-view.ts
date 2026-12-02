import { z } from "zod";

/**
 * Mobile view from the extension's popup: the tab the popup is about drawn
 * as a phone's (input-mode's Mobile view, which the page owns) AND its window
 * sized so the page is the Phone device size — what a page cannot do for
 * itself. Off sets the page back and puts the window back as it was.
 *
 * The popup reads the state from the page (`mobileView`); the worker
 * (`background.ts`) runs the switch (`setMobileView`), since resizing the
 * window may close the popup.
 */

/** Mobile view of the tab the popup is about. */
export const MobileViewStateSchema = z.discriminatedUnion("kind", [
  /** Not an equin page that has booted (no input-mode stamp on `<html>`),
   *  or a page Chrome lets no extension script (chrome://, the Web Store). */
  z.object({ kind: z.literal("unsupported") }),
  z.object({ kind: z.literal("ready"), on: z.boolean() }),
]);
export type MobileViewState = z.infer<typeof MobileViewStateSchema>;

/** The popup → worker command. */
export const MobileViewCommandSchema = z.object({
  type: z.literal("mobile-view.set"),
  tabId: z.number().int(),
  on: z.boolean(),
});
export type MobileViewCommand = z.infer<typeof MobileViewCommandSchema>;

/** Where the worker keeps where a tab stood before Mobile view moved it into
 *  its phone window (`chrome.storage.session`, per tab), to move it back on
 *  off. Absent: Mobile view did not move it. */
export function mobileViewRestoreKey(tabId: number): string {
  return `mobile-view.restore.${tabId}`;
}

export const WindowRestoreSchema = z.object({
  /** The window the tab was in, and its place in that window's tab strip. */
  windowId: z.number().int(),
  index: z.number().int().nonnegative(),
});
export type WindowRestore = z.infer<typeof WindowRestoreSchema>;
