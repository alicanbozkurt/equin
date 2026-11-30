/**
 * The long-press timings, written once: how long a finger holds still before
 * the press opens the context menu, and how far it may drift meanwhile (a
 * finger is never perfectly still) before the press counts as a scroll.
 * 450ms: just under the OS's own long-press (iOS starts selecting text at
 * about 500ms, Android's timeout is 400–500ms), so on iOS the menu wins the
 * race with the text selection it would otherwise lose.
 */
export const LONG_PRESS_MS = 450;

/** How far (px) a held finger may drift and still be a press, not a pan. */
export const PRESS_SLOP = 8;

/**
 * Where a touch press stands.
 *
 * - `holding` — down, still within the slop, the timer running.
 * - `moved` — it drifted past the slop: a scroll or a drag, never a menu.
 * - `claimed` — the long-press fired and a handler opened a menu
 *   (`preventDefault` on the `contextmenu`).
 * - `declined` — it fired and nobody wanted it: the browser's own long-press
 *   (text selection, a link's preview) is left alone.
 * - `native` — the browser fired its own `contextmenu` first (Android does,
 *   iOS never): that event is the menu, the timer stands down.
 * - `taken` — another gesture took the press (it landed on something a
 *   finger can drag).
 */
export type PressPhase =
  "holding" | "moved" | "claimed" | "declined" | "native" | "taken";

/**
 * What to do with the browser's own `contextmenu` arriving during a press.
 *
 * A press that already opened a menu swallows it (the app's handlers saw the
 * synthesized one and must not see it twice), and so does a press a drag
 * took (Android's long-press timeout would otherwise open the row's menu in
 * the middle of the drag). Anything else lets it through — before the timer
 * it IS the long-press (Android), after a declined one it is the browser's
 * own menu.
 */
export function nativeMenuAction(phase: PressPhase): "swallow" | "let-through" {
  return phase === "claimed" || phase === "taken" ? "swallow" : "let-through";
}

/** Whether a finger at `(x, y)` drifted out of a press that began at `from`. */
export function driftedPastSlop(
  from: { x: number; y: number },
  x: number,
  y: number,
): boolean {
  return Math.hypot(x - from.x, y - from.y) > PRESS_SLOP;
}
