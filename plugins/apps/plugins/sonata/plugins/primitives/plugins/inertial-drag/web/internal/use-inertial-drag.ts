import { useCallback, useEffect, useRef, useState } from "react";
import { useLatestRef } from "@plugins/primitives/plugins/latest-ref/web";
import {
  createVelocityTracker,
  flingPosition,
  flingVelocity,
} from "@plugins/apps/plugins/sonata/plugins/primitives/plugins/inertial-drag/core";

export interface InertialDragConfig {
  axis: "x" | "y";
  /** Convert pointer pixels → value units (sign sets direction). e.g. 1/pxPerSecond. */
  unitsPerPixel: number;
  /** Inclusive clamp for the emitted value, in units. Motion hard-stops at a bound. */
  bounds: readonly [min: number, max: number];
  /** Value at the instant a grab begins — resync point with the consumer's live state. Sampled once per grab. */
  origin: () => number;
  /** Called every frame of drag AND fling with the new absolute clamped value. */
  onScrub: (value: number) => void;
  /** Motion begins (pointer down). */
  onGrab?: () => void;
  /** All motion stopped (release with no fling, or fling came to rest). */
  onSettle?: () => void;
  /** Deceleration constant k (1/s). Higher = stops sooner. Default tuned (~5). */
  friction?: number;
  /** Pointer speed (px/s) below which a fling is considered already stopped. Default tuned (~10). */
  minVelocity?: number;
}

export interface InertialDragHandle {
  handlers: Pick<
    React.DOMAttributes<Element>,
    | "onPointerDown"
    | "onPointerMove"
    | "onPointerUp"
    | "onPointerCancel"
    | "onLostPointerCapture"
  >;
  phase: "idle" | "dragging" | "flinging";
}

const DEFAULT_FRICTION = 5;
const DEFAULT_MIN_VELOCITY = 10;

/** Where a grab started: the pointer position and the value it maps to. */
interface Anchor {
  startPixel: number;
  originValue: number;
}

/** What the surface is doing — the phase, with what that phase owns. */
type Motion =
  | { kind: "idle" }
  | { kind: "dragging"; pointerId: number; anchor: Anchor }
  | { kind: "flinging"; raf: number };

/** The live drag `pointerId` owns, if it owns the grab. */
function ownDrag(
  m: Motion,
  pointerId: number,
): Extract<Motion, { kind: "dragging" }> | null {
  return m.kind === "dragging" && m.pointerId === pointerId ? m : null;
}

/** Clamp a value to an inclusive `[min, max]` range, reporting whether it hit a bound. */
function clampToBounds(
  value: number,
  bounds: readonly [number, number],
): { value: number; atBound: boolean } {
  const [min, max] = bounds;
  if (value <= min) return { value: min, atBound: true };
  if (value >= max) return { value: max, atBound: true };
  return { value, atBound: false };
}

/**
 * One-dimensional drag-to-scrub with release momentum.
 *
 * Runs the physics internally in PIXEL space — `friction` and `minVelocity` are
 * therefore scale-invariant — and converts to the consumer's value units only at
 * emit time via `unitsPerPixel`, hard-clamped to `bounds`. A fling stops the
 * instant it hits a bound (no rubber-band). The hook OWNS the position during a
 * drag/fling: it reads `origin()` exactly once per grab and never again, so
 * there is no feedback loop with the consumer's live state.
 *
 * One grab at a time, owned by the pointer that started it: a second finger, or
 * a mouse pressed elsewhere and released over the surface, neither moves nor
 * ends it. A fling carries its own anchor, so nothing but its own cancel stops it.
 */
export function useInertialDrag(
  config: InertialDragConfig,
): InertialDragHandle {
  // Read live config through a ref so the returned handlers stay stable across
  // renders (the surface re-attaches nothing on every config change).
  const configRef = useLatestRef(config);

  const [phase, setPhase] = useState<InertialDragHandle["phase"]>("idle");

  const tracker = useRef(createVelocityTracker()).current;
  const motion = useRef<Motion>({ kind: "idle" });

  const cancelFling = useCallback(() => {
    if (motion.current.kind === "flinging") {
      cancelAnimationFrame(motion.current.raf);
      motion.current = { kind: "idle" };
    }
  }, []);

  const axisPixel = useCallback(
    (e: { clientX: number; clientY: number }): number =>
      configRef.current.axis === "y" ? e.clientY : e.clientX,
    [],
  );

  /** Map a pixel position to the clamped unit value, reporting a bound-hit. */
  const toValue = useCallback(
    (anchor: Anchor, pixel: number): { value: number; atBound: boolean } => {
      const { unitsPerPixel, bounds } = configRef.current;
      const raw =
        anchor.originValue + (pixel - anchor.startPixel) * unitsPerPixel;
      return clampToBounds(raw, bounds);
    },
    [],
  );

  const onPointerDown = useCallback(
    (e: React.PointerEvent<Element>) => {
      // One grab at a time: a second pointer does not steal it — while the
      // owner still holds its capture. A drag whose capture is gone without a
      // release reaching us (the handlers came off the surface mid-drag) is
      // dead, so a new press grabs afresh.
      const m = motion.current;
      if (
        m.kind === "dragging" &&
        e.currentTarget.hasPointerCapture(m.pointerId)
      ) {
        return;
      }
      // Grab-to-catch: an in-flight fling stops the instant the surface is grabbed.
      cancelFling();
      e.currentTarget.setPointerCapture(e.pointerId);
      const pixel = axisPixel(e);
      motion.current = {
        kind: "dragging",
        pointerId: e.pointerId,
        anchor: { startPixel: pixel, originValue: configRef.current.origin() },
      };
      tracker.reset();
      tracker.sample(e.timeStamp, pixel);
      configRef.current.onGrab?.();
      setPhase("dragging");
    },
    [axisPixel, cancelFling, tracker],
  );

  const onPointerMove = useCallback(
    (e: React.PointerEvent<Element>) => {
      const drag = ownDrag(motion.current, e.pointerId);
      // Only while the primary button is held (a live drag).
      if (!drag || (e.buttons & 1) === 0) return;
      const pixel = axisPixel(e);
      const { value } = toValue(drag.anchor, pixel);
      configRef.current.onScrub(value);
      tracker.sample(e.timeStamp, pixel);
    },
    [axisPixel, toValue, tracker],
  );

  const release = useCallback(
    (e: React.PointerEvent<Element>) => {
      const drag = ownDrag(motion.current, e.pointerId);
      if (!drag) return;
      const { anchor } = drag;
      motion.current = { kind: "idle" };
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }

      const friction = configRef.current.friction ?? DEFAULT_FRICTION;
      const minVelocity = configRef.current.minVelocity ?? DEFAULT_MIN_VELOCITY;
      const v0 = tracker.velocity(); // px/s, signed in the drag direction.

      // Below the threshold → no coast: settle immediately at the current value.
      if (Math.abs(v0) < minVelocity) {
        setPhase("idle");
        configRef.current.onSettle?.();
        return;
      }

      // Decay rAF: sample the closed-form fling by elapsed wall-time so it is
      // frame-rate-independent, from the grab's own anchor.
      setPhase("flinging");
      const releasePixel = axisPixel(e);
      const releaseTime = performance.now();

      const step = () => {
        const t = (performance.now() - releaseTime) / 1000;
        const pixel = flingPosition(releasePixel, v0, friction, t);
        const { value, atBound } = toValue(anchor, pixel);
        configRef.current.onScrub(value);

        const stopped =
          Math.abs(flingVelocity(v0, friction, t)) < minVelocity || atBound;
        if (stopped) {
          motion.current = { kind: "idle" };
          setPhase("idle");
          configRef.current.onSettle?.();
          return;
        }
        motion.current = { kind: "flinging", raf: requestAnimationFrame(step) };
      };
      motion.current = { kind: "flinging", raf: requestAnimationFrame(step) };
    },
    [axisPixel, toValue, tracker],
  );

  // The owner losing its capture without a pointerup (the element
  // re-parented, a context menu) ends the drag where it is — no coast, since
  // nothing was let go of. After a release the motion has already moved on,
  // so the lostpointercapture that follows it is ignored.
  const onLostPointerCapture = useCallback((e: React.PointerEvent<Element>) => {
    if (!ownDrag(motion.current, e.pointerId)) return;
    motion.current = { kind: "idle" };
    setPhase("idle");
    configRef.current.onSettle?.();
  }, []);

  // Cancel any in-flight fling on unmount.
  useEffect(() => cancelFling, [cancelFling]);

  return {
    handlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp: release,
      onPointerCancel: release,
      onLostPointerCapture,
    },
    phase,
  };
}
