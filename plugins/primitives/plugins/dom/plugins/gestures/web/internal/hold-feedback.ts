import { prefersReducedMotion } from "@plugins/primitives/plugins/css/plugins/motion/web";

/**
 * What a finger feels and sees while it holds: a hold that is about to do
 * something (open a menu, select, show a tooltip, pick an item up) answers
 * before and when it takes, as Android's own long-press does.
 *
 * - **During the hold** — a ring at the finger, filling toward the moment the
 *   hold takes ({@link HOLD_RING_SHOW_MS} after the press, so a tap or the
 *   start of a scroll draws nothing).
 * - **When it takes** — the ring pulses out and a haptic tick plays where the
 *   device has one ({@link hapticTick}).
 * - **A drag picked up** — the item pops where it was pressed
 *   ({@link pickUpByTouch}), and its menu opens under the held finger (the
 *   long-press installer, told by {@link whenPickedUp}).
 * - **Let go before it takes, or nothing took it** — the ring fades.
 *
 * Only a finger's press is fed back (the long-press installer watches touch
 * pointers only; the touch drag sensor answers touch events only), so a mouse
 * never sees a ring nor pops an item this way.
 */

/** How long a press must hold before its ring shows (ms): a tap is shorter. */
export const HOLD_RING_SHOW_MS = 150;

/** The ring's diameter (px): about a fingertip. */
const RING_SIZE = 48;

/** How the hold ended, as the ring shows it. */
export type HoldOutcome = "took" | "let-go";

export interface HoldRing {
  /** The press now takes at `ms` after its start (a drag's hold is shorter
   *  than a long-press's). Before the ring shows only. */
  retime(ms: number): void;
  /** The hold is over: pulse (it took) or fade (it did not). Idempotent. */
  settle(outcome: HoldOutcome): void;
}

/**
 * A haptic tick where the device has one: `navigator.vibrate` (Android).
 * iOS Safari has no vibrate API, and its one haptic a page can cause (the
 * `<input type=checkbox switch>` toggle) needs a user activation since
 * WebKit 288403 — a held finger is none — so iOS gets the visual cue only.
 * Chrome refuses (and logs an intervention) before the page's first
 * activation: the first hold on a fresh page has no tick.
 */
export function hapticTick(): void {
  if (
    "vibrate" in navigator &&
    navigator.userActivation?.hasBeenActive === true
  )
    navigator.vibrate(20);
}

/**
 * The ring of a press held at `at` (client px) that would take `takesAtMs`
 * after it began. Nothing is drawn until {@link HOLD_RING_SHOW_MS}.
 */
export function holdRing(
  at: { x: number; y: number },
  takesAtMs: number,
): HoldRing {
  const startedAt = performance.now();
  let takesAt = takesAtMs;
  let el: HTMLElement | null = null;
  let settled = false;
  const showTimer = setTimeout(show, HOLD_RING_SHOW_MS);

  function show(): void {
    if (settled) return;
    const ring = document.createElement("div");
    ring.setAttribute("aria-hidden", "true");
    ring.dataset.holdRing = "";
    Object.assign(ring.style, {
      position: "fixed",
      left: `${at.x - RING_SIZE / 2}px`,
      top: `${at.y - RING_SIZE / 2}px`,
      width: `${RING_SIZE}px`,
      height: `${RING_SIZE}px`,
      borderRadius: "50%",
      border: "2px solid var(--primary)",
      background: "color-mix(in oklab, var(--primary) 18%, transparent)",
      pointerEvents: "none",
      zIndex: "var(--z-max)",
    });
    document.body.append(ring);
    el = ring;
    const left = Math.max(0, startedAt + takesAt - performance.now());
    ring.animate(
      prefersReducedMotion()
        ? [{ opacity: 0 }, { opacity: 1 }]
        : [
            { opacity: 0, scale: "0.3" },
            { opacity: 1, scale: "1" },
          ],
      { duration: left, easing: "linear", fill: "forwards" },
    );
  }

  return {
    retime(ms) {
      if (el === null) takesAt = ms;
    },
    settle(outcome) {
      if (settled) return;
      settled = true;
      clearTimeout(showTimer);
      const ring = el;
      if (ring === null) return;
      const out =
        outcome === "took" && !prefersReducedMotion()
          ? ring.animate(
              [
                { opacity: 1, scale: "1" },
                { opacity: 0, scale: "1.5" },
              ],
              {
                duration: 220,
                easing: "ease-out",
                fill: "forwards",
              },
            )
          : ring.animate([{ opacity: 0 }], {
              duration: 120,
              fill: "forwards",
            });
      out.onfinish = () => ring.remove();
      out.oncancel = () => ring.remove();
    },
  };
}

/** What the long-press installer does when the press a drag claimed picks
 *  its item up, by the event that started that press. */
const onPickUpOf = new WeakMap<Event, () => void>();

/** The long-press installer: `start` began a drag's press; `pickedUp` runs
 *  when its hold picks the item up (the ring's pulse, the held menu). */
export function whenPickedUp(start: Event, pickedUp: () => void): void {
  onPickUpOf.set(start, pickedUp);
}

/** The press starts whose hold picked an item up ({@link pickUpByTouch}). */
const pickedUp = new WeakSet<Event>();

/** Whether the hold `start` began picked an item up: a drag that started,
 *  as opposed to a press released before the hold took. */
export function wasPickedUp(start: Event): boolean {
  return pickedUp.has(start);
}

/**
 * A finger's hold picked `node` up for a drag: the tick, the ring of the
 * press `start` began pulses out, the item pops, and its long-press menu
 * opens while the finger still holds it (the long-press installer) (a brief scale up and
 * back) where it was pressed. Called by the touch drag sensor
 * (`sortable-list`'s `useDragSensors`) when its hold activates, with the
 * press's start event — the one it claimed.
 *
 * A pop, never a lift held for the drag: a list that drags a copy (a
 * `DragOverlay`, rank-reorder) leaves its source row in place, which must
 * not look picked up, and dnd-kit measures the node without undoing a
 * `scale` it holds.
 */
export function pickUpByTouch(start: Event, node: HTMLElement | null): void {
  pickedUp.add(start);
  hapticTick();
  if (node !== null && !prefersReducedMotion())
    node.animate([{ scale: "1" }, { scale: "1.03" }, { scale: "1" }], {
      duration: 220,
      easing: "ease-out",
    });
  // Last: the installer opens the item's menu now, under the held finger.
  onPickUpOf.get(start)?.();
}
