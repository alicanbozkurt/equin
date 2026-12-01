import { isFingerPointer } from "@plugins/primitives/plugins/dom/plugins/input-mode/web";
import {
  driftedPastSlop,
  LONG_PRESS_MS,
  nativeMenuAction,
  type PressPhase,
} from "../../core";

/**
 * Long-press opens the context menu — every one in the app, with nothing to
 * wire: there is ONE context-menu path, the `contextmenu` event.
 *
 * A mouse's right-click fires it. A finger's long-press fires it on Android,
 * never on iOS. So this installer, mounted once, watches touch presses on the
 * window; a press held {@link LONG_PRESS_MS} within the slop
 * dispatches a `contextmenu` at its target — a `PointerEvent` whose
 * `pointerType` says it came from a finger, at the finger's point — and every
 * `onContextMenu` handler, today's and tomorrow's, opens its menu by touch.
 *
 * Exactly one reaches the handlers per press:
 *
 * - the browser's own (Android) arrives first → it is the menu; the timer
 *   stands down;
 * - ours arrives first and a handler took it (`preventDefault`) → the
 *   browser's, if it follows, is swallowed before any handler sees it, and
 *   so is the click the release would make; until the release the page
 *   neither selects text nor shows the OS callout over the menu;
 * - ours arrives and nobody took it → the browser's own long-press (text
 *   selection, a link preview) is left alone.
 *
 * Text entry keeps the browser's long-press (selecting, the caret loupe): a
 * press that lands in an input, a textarea or an editable region is not
 * watched. A press another gesture takes stands down through
 * {@link claimPress}: the touch drag sensor claims every press that
 * lands on something draggable (a hold there is a drag, never a menu).
 *
 * A finger is whatever input-mode's `isFingerPointer` says: a touch, or a
 * mouse while Touch mode forces touch in this window (a laptop trying the
 * touch layout) — its held left button long-presses as a finger would, and
 * the `contextmenu` it makes says `touch` like any finger's.
 *
 * Pens are left to the platform: Windows and Android open the menu on a pen
 * hold themselves, and dnd-kit's pointer sensor cancels every `contextmenu`
 * while a pen press on a draggable is pending, which would read as a menu
 * opened.
 */

/** The press being watched (one finger: a second one ends it). */
interface Press {
  readonly pointerId: number;
  /** The `pointerdown` that began it: a drag sensor may claim it
   *  ({@link claimPress}) even where its bubbling to the window is stopped. */
  readonly down: Event;
  readonly start: { x: number; y: number };
  readonly target: Element;
  phase: PressPhase;
  timer: ReturnType<typeof setTimeout> | null;
  /** While claimed: puts the target's selection style back. */
  release: (() => void) | null;
}

/** The events this installer dispatched, so its own listener lets them pass. */
const synthesized = new WeakSet<Event>();
/** The press starts (`touchstart` / `pointerdown`) another gesture claimed
 *  ({@link claimPress}). */
const claimed = new WeakSet<Event>();

/** How long after a claimed release its click may still arrive (ms). */
const CLICK_AFTER_RELEASE_MS = 600;

/** Where text entry owns the long-press. */
const TEXT_ENTRY = "input, textarea, select";

/** In text entry: a field, or an editable region — unless the nearest
 *  `contenteditable` is "false" (an editor's chip, which is not text). The
 *  same reading as gesture-origin's `isChromeGesture`. */
function inTextEntry(el: Element): boolean {
  if (el.closest(TEXT_ENTRY) !== null) return true;
  const host = el.closest("[contenteditable]");
  return host !== null && host.getAttribute("contenteditable") !== "false";
}

/** Inline style that keeps iOS from selecting the word under a held finger
 *  and from drawing its callout, while a claimed press is down. */
const HOLD_STYLE = ["-webkit-user-select", "-webkit-touch-callout"] as const;

/**
 * Hold selection off on the pressed element (where iOS would start it) —
 * never on `<html>`, whose every write restyles the whole page. Returns the
 * release, which puts back whatever inline value the element had.
 */
function holdSelection(el: Element): () => void {
  if (!(el instanceof HTMLElement || el instanceof SVGElement)) return () => {};
  const style = el.style;
  const before = HOLD_STYLE.map((prop) => style.getPropertyValue(prop));
  for (const prop of HOLD_STYLE) style.setProperty(prop, "none");
  return () => {
    HOLD_STYLE.forEach((prop, i) => {
      const was = before[i];
      if (was) style.setProperty(prop, was);
      else style.removeProperty(prop);
    });
  };
}

function stop(press: Press, phase: PressPhase): void {
  if (phase !== "claimed") {
    press.release?.();
    press.release = null;
  }
  if (press.timer !== null) clearTimeout(press.timer);
  press.timer = null;
  press.phase = phase;
}

/**
 * Another gesture takes this press: its long-press must not open a menu under
 * it. Pass the event that started it — a finger's `touchstart`, or the
 * `pointerdown` of a mouse acting as a finger (the drag sensors do, from their
 * activators: a press on something draggable is a drag, never a menu). The
 * installer reads the mark when that event bubbles to the window.
 */
export function claimPress(start: Event): void {
  claimed.add(start);
}

function fire(press: Press): void {
  press.timer = null;
  if (press.phase !== "holding") return;
  if (claimed.has(press.down)) {
    press.phase = "taken";
    return;
  }
  const menu = new PointerEvent("contextmenu", {
    bubbles: true,
    cancelable: true,
    composed: true,
    clientX: press.start.x,
    clientY: press.start.y,
    button: 2,
    pointerId: press.pointerId,
    // A finger's long-press, whatever made it: a mouse acting as a finger is
    // one too, so every handler reading `pointerType` treats them alike.
    pointerType: "touch",
    isPrimary: true,
  });
  synthesized.add(menu);
  // A target that left the document since the press began has no menu.
  if (!press.target.isConnected) {
    press.phase = "declined";
    return;
  }
  press.target.dispatchEvent(menu);
  if (!menu.defaultPrevented) {
    press.phase = "declined";
    return;
  }
  press.phase = "claimed";
  // The OS may already have begun selecting the word under the finger; and
  // nothing cancels the touch, so stop it beginning until the release.
  window.getSelection()?.removeAllRanges();
  press.release = holdSelection(press.target);
  // A tick of haptics where the device has it (Android; iOS has no API).
  // Chrome refuses — and logs an intervention — before the page's first
  // activation, which a held finger is not yet.
  if ("vibrate" in navigator && navigator.userActivation.hasBeenActive)
    navigator.vibrate(10);
}

export function installLongPressMenu(): () => void {
  let current: Press | null = null;
  /** The release of a press whose menu opened, until its click is eaten. */
  let eatClick: { readonly pointerId: number; readonly until: number } | null =
    null;

  // A touch's claim is on its `touchstart`, a later event than the press's
  // `pointerdown`: read as it bubbles to the window. (A pointerdown's claim is
  // read at the timer, from the press itself.)
  const onPressStart = (e: Event): void => {
    if (claimed.has(e) && current?.phase === "holding") stop(current, "taken");
  };

  const onDown = (e: PointerEvent): void => {
    // A new press: whatever click the last release owed has not come.
    eatClick = null;
    if (current) {
      // A second finger: a pinch or a two-finger scroll, never a long-press.
      stop(current, "taken");
      if (e.pointerId !== current.pointerId) return;
    }
    current = null;
    if (!isFingerPointer(e.pointerType)) return;
    // A mouse acting as a finger presses with its main button; a right-click
    // is its own contextmenu.
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if (!e.isPrimary || !(e.target instanceof Element)) return;
    if (inTextEntry(e.target)) return;
    const press: Press = {
      pointerId: e.pointerId,
      down: e,
      start: { x: e.clientX, y: e.clientY },
      target: e.target,
      phase: "holding",
      timer: null,
      release: null,
    };
    press.timer = setTimeout(() => fire(press), LONG_PRESS_MS);
    current = press;
  };

  const onMove = (e: PointerEvent): void => {
    if (current?.pointerId !== e.pointerId || current.phase !== "holding")
      return;
    if (driftedPastSlop(current.start, e.clientX, e.clientY))
      stop(current, "moved");
  };

  const onEnd = (e: PointerEvent): void => {
    if (current?.pointerId !== e.pointerId) return;
    if (current.phase === "claimed" && e.type === "pointerup")
      eatClick = {
        pointerId: e.pointerId,
        until: performance.now() + CLICK_AFTER_RELEASE_MS,
      };
    // Released: the press is over (any phase but "claimed" puts the
    // target's selection style back).
    stop(current, current.phase === "claimed" ? "declined" : "moved");
    current = null;
  };

  const onContextMenu = (e: MouseEvent): void => {
    if (synthesized.has(e)) return;
    const press = current;
    if (press === null) return;
    if (press.phase === "holding") {
      // The browser's own long-press menu, before ours: it is the one.
      stop(press, "native");
      return;
    }
    if (nativeMenuAction(press.phase) === "swallow") {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
  };

  const onClick = (e: MouseEvent): void => {
    const owed = eatClick;
    if (owed === null) return;
    eatClick = null;
    // Chrome's click is a PointerEvent naming its pointer: only that
    // release's click is eaten. Elsewhere, the first click right after it.
    const pointerId = e instanceof PointerEvent ? e.pointerId : owed.pointerId;
    if (pointerId !== owed.pointerId || performance.now() > owed.until) return;
    e.preventDefault();
    e.stopImmediatePropagation();
  };

  const capture = { capture: true } as const;
  window.addEventListener("pointerdown", onDown, capture);
  window.addEventListener("pointermove", onMove, capture);
  window.addEventListener("pointerup", onEnd, capture);
  window.addEventListener("pointercancel", onEnd, capture);
  window.addEventListener("contextmenu", onContextMenu, capture);
  window.addEventListener("click", onClick, capture);
  // Bubble, not capture: the drag sensor marks the event on its way up.
  window.addEventListener("touchstart", onPressStart, { passive: true });
  return () => {
    if (current) stop(current, "taken");
    current = null;
    eatClick = null;
    window.removeEventListener("pointerdown", onDown, capture);
    window.removeEventListener("pointermove", onMove, capture);
    window.removeEventListener("pointerup", onEnd, capture);
    window.removeEventListener("pointercancel", onEnd, capture);
    window.removeEventListener("contextmenu", onContextMenu, capture);
    window.removeEventListener("click", onClick, capture);
    window.removeEventListener("touchstart", onPressStart);
  };
}
