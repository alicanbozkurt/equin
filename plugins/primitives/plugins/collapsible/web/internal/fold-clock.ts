import {
  findScrollParent,
  holdScrollRoom,
  ScrollParentUnknownError,
  type ScrollRoomHold,
} from "@plugins/primitives/plugins/dom/plugins/auto-scroll/web";

/**
 * The fold clock: how every fold starts its tween — a nested box's
 * (`FoldMotion`) and a flat list's rows (`useRowFold`) alike.
 *
 * The caller pins the fold's first frame in inline style during the commit;
 * `startFold` runs `start` on the next animation frame, handing it the time
 * the tween starts from: `performance.now()`, never the frame's own stamp.
 * Mounting what a fold reveals can hold the main thread for a long while,
 * and the frame stamp predates that work — a tween dated from it would have
 * elapsed by its first paint, and the content would snap open instead.
 *
 * The callback runs before the very next paint, so the clock itself costs no
 * frame: whatever passes between a click and the first moving frame is the
 * commit's own work (render, style, layout) — `e2e/fold-latency.ts` measures
 * it.
 *
 * **A fold that closes holds its scroller's end.** Content folding away at
 * the end of a scroller would clamp its offset and pull everything on screen
 * down (a section collapsed at the bottom of Mail's Inbox moved its header
 * 800 px away from the pointer). Every fold says whether it `closes`, and a
 * closing one takes auto-scroll's `holdScrollRoom` on the box's scroller
 * from the commit until `end()` — so no fold can shrink content without it,
 * whichever primitive draws the fold.
 */
export interface FoldRun {
  /**
   * The fold is over: finished (its last frame in layout), interrupted by
   * another, or dropped with its box. Cancels a start still waiting and
   * lets go of the scroller's end. Idempotent.
   */
  end(): void;
}

export interface StartFoldOptions {
  /**
   * The fold leaves the content shorter (something folds away): the
   * scroller's end is held until `end()`.
   */
  closes: boolean;
  /**
   * The line a closing fold hangs from — its trigger, a section's header —
   * kept where it is on screen while the fold lands (`holdScrollRoom`'s
   * `anchor`: it matters when it is pinned and its own section folds away
   * under it). Default: none.
   */
  anchor?: Element | null;
  /** Start now, in this call (reduced motion: nothing to protect from a
   *  slow commit). Default: on the next animation frame. */
  immediate?: boolean;
}

/**
 * Start a fold of `box` (the element that moves): `start` runs on the next
 * animation frame — or at once when `immediate` — with the time its tween
 * starts from. Call it in the commit (a layout effect), before the shrink
 * reaches layout.
 */
export function startFold(
  box: HTMLElement,
  { closes, anchor = null, immediate = false }: StartFoldOptions,
  start: (startTime: number) => void,
): FoldRun {
  const room = closes ? holdEnd(box, anchor) : null;
  let frame: number | null = null;
  if (immediate) start(performance.now());
  else
    frame = requestAnimationFrame(() => {
      frame = null;
      start(performance.now());
    });
  return {
    end: () => {
      if (frame !== null) cancelAnimationFrame(frame);
      frame = null;
      room?.landed();
    },
  };
}

function holdEnd(
  box: HTMLElement,
  anchor: Element | null,
): ScrollRoomHold | null {
  try {
    return holdScrollRoom(findScrollParent(box), { anchor });
  } catch (err) {
    // No flaw: before the page's stylesheet applies nothing scrolls yet, so
    // there is no reader's view to hold.
    if (err instanceof ScrollParentUnknownError) return null;
    throw err;
  }
}
