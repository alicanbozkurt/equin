/** The pointer fields the recogniser reads (a DOM `PointerEvent` fits). */
export interface PanZoomPointer {
  readonly pointerId: number;
  readonly clientX: number;
  readonly clientY: number;
  readonly button: number;
  readonly target: unknown;
}

/** A client-coordinate point. */
export interface ClientPoint {
  readonly x: number;
  readonly y: number;
}

/** What the gestures on a pan / zoom surface mean, as they happen. */
export interface PanZoomHandlers {
  /** A press released without moving past the threshold, and no second
   *  finger joined it. `target` is where it went down. */
  onTap?(tap: ClientPoint & { readonly target: unknown }): void;
  /** One pointer moved past the threshold: a pan begins. */
  onPanStart?(): void;
  /** The pan moved `(dx, dy)` client px since its press went down. */
  onPan?(dx: number, dy: number): void;
  /** The pan's pointer lifted or was cancelled. */
  onPanEnd?(): void;
  /** A second pointer went down: a pinch begins (any pan ends first). */
  onPinchStart?(): void;
  /** The fingers are `ratio` times as far apart as when the pinch began,
   *  centred on `mid` (client px). */
  onPinch?(ratio: number, mid: ClientPoint): void;
  /** One of the two fingers lifted. The other does not pan until it lifts
   *  too, so the end of a pinch never jumps the view. */
  onPinchEnd?(): void;
}

/** px a press travels before it is a pan, not a tap. */
export const PAN_THRESHOLD = 4;

interface Press {
  readonly start: ClientPoint;
  readonly target: unknown;
  moved: boolean;
}

const distance = (a: ClientPoint, b: ClientPoint) =>
  Math.hypot(a.x - b.x, a.y - b.y);

/**
 * Tap, pan and pinch recognised from a surface's pointer events — mouse, pen
 * and touch alike. Framework-free and pure over its input: feed it the
 * surface's `pointerdown / move / up / cancel` and it calls the handlers. The
 * view math (what a pan or a pinch does to an image, a canvas, a roll) stays
 * the caller's; this only says which gesture is happening.
 *
 * The surface must claim its touches (`touch-action: none`), or the browser
 * takes the second finger for its own page zoom; the caller captures each
 * pointer on down so a drag that leaves the surface keeps reporting.
 */
export function createPanZoom(handlers: PanZoomHandlers) {
  const pointers = new Map<number, ClientPoint>();
  let press: Press | null = null;
  let pinch: { readonly distance: number } | null = null;

  function end(e: PanZoomPointer, released: boolean) {
    if (!pointers.has(e.pointerId)) return;
    pointers.delete(e.pointerId);
    if (pinch) {
      if (pointers.size < 2) {
        pinch = null;
        handlers.onPinchEnd?.();
      }
      return;
    }
    const p = press;
    press = null;
    if (!p) return;
    if (p.moved) handlers.onPanEnd?.();
    else if (released)
      handlers.onTap?.({ x: e.clientX, y: e.clientY, target: p.target });
  }

  return {
    down(e: PanZoomPointer) {
      if (e.button !== 0) return;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.size === 1) {
        press = {
          start: { x: e.clientX, y: e.clientY },
          target: e.target,
          moved: false,
        };
      } else if (pointers.size === 2) {
        if (press?.moved) handlers.onPanEnd?.();
        press = null;
        const [a, b] = [...pointers.values()] as [ClientPoint, ClientPoint];
        pinch = { distance: distance(a, b) };
        handlers.onPinchStart?.();
      }
    },

    move(e: PanZoomPointer) {
      if (!pointers.has(e.pointerId)) return;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinch) {
        if (pointers.size !== 2) return;
        const [a, b] = [...pointers.values()] as [ClientPoint, ClientPoint];
        // Two fingers down on one spot: no ratio to take yet.
        if (pinch.distance === 0) return;
        handlers.onPinch?.(distance(a, b) / pinch.distance, {
          x: (a.x + b.x) / 2,
          y: (a.y + b.y) / 2,
        });
        return;
      }
      if (!press) return;
      const dx = e.clientX - press.start.x;
      const dy = e.clientY - press.start.y;
      if (!press.moved) {
        if (Math.hypot(dx, dy) <= PAN_THRESHOLD) return;
        press.moved = true;
        handlers.onPanStart?.();
      }
      handlers.onPan?.(dx, dy);
    },

    up(e: PanZoomPointer) {
      end(e, true);
    },

    cancel(e: PanZoomPointer) {
      end(e, false);
    },
  };
}

export type PanZoom = ReturnType<typeof createPanZoom>;
