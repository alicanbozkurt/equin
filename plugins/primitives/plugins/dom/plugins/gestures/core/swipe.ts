import { PRESS_SLOP } from "./long-press";

/** Which edge an edge swipe starts from. */
export type SwipeEdge = "left" | "right" | "top" | "bottom";

/** Which way a finger travelled. */
export type SwipeDirection = "left" | "right" | "up" | "down";

/** A finger sample: client coordinates and a timestamp in ms. */
export interface SwipePoint {
  readonly x: number;
  readonly y: number;
  readonly t: number;
}

/** The surface the swipe runs over, in client coordinates. */
export interface SwipeBox {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

export interface SwipeOptions {
  /** The axis the swipe runs along. Derived from `edge` when one is given. */
  readonly axis?: "x" | "y";
  /**
   * An edge swipe: only a touch that starts within `edgeWidth` of this edge
   * of the box counts, and only travel away from the edge (into the box) —
   * the Back gesture of a stack.
   */
  readonly edge?: SwipeEdge;
  /** How close to the edge (px) an edge swipe must start. Default 24. */
  readonly edgeWidth?: number;
}

/** What a move means so far. */
export type SwipeMove =
  /** Not past the slop yet: could still be a tap, a scroll or the swipe.
   *  `leaning`: so far it heads along the swipe (into the box, for an edge
   *  swipe) — its moves are the swipe's to hold, or the browser starts
   *  scrolling that way before the swipe can lock. */
  | { readonly kind: "pending"; readonly leaning: boolean }
  /** It went the other way (a scroll across the axis): the swipe let go. */
  | { readonly kind: "rejected" }
  /** It is the swipe: `offset` px along the axis (signed: + is right / down;
   *  an edge swipe's is never back past where it started). */
  | { readonly kind: "swiping"; readonly offset: number };

/**
 * Where a released swipe let go: its `offset` (px along the axis, signed as
 * the moves' were) and its `velocity` at release (px/ms along the axis,
 * signed the same way, measured over the last 100ms) — what a surface that
 * settles between several resting places (a sheet's detents) projects.
 */
export interface SwipeRelease {
  readonly offset: number;
  readonly velocity: number;
}

/** How a released swipe ended. */
export type SwipeEnd =
  /** It never became a swipe (a tap, a scroll, a rejected start). */
  | { readonly kind: "none" }
  /** Far or fast enough: do the thing. */
  | ({
      readonly kind: "commit";
      readonly direction: SwipeDirection;
    } & SwipeRelease)
  /** It moved, but let go short and slow: spring back. */
  | ({ readonly kind: "cancel" } & SwipeRelease);

/** Fraction of the box's extent past which a release commits. */
export const SWIPE_COMMIT_FRACTION = 0.3;
/** Release speed (px/ms) in the swipe's direction that commits however short. */
export const SWIPE_COMMIT_VELOCITY = 0.4;
/** A flick must still travel this far (px) to commit: a twitch is not a swipe. */
const FLICK_MIN = 3 * PRESS_SLOP;
/** The speed at release is measured over the last this-many ms. */
const VELOCITY_WINDOW_MS = 100;
const DEFAULT_EDGE_WIDTH = 24;

/** The axis a swipe runs along: its edge's, else the one it names. */
export function swipeAxisOf(options: SwipeOptions): "x" | "y" {
  if (options.edge === "left" || options.edge === "right") return "x";
  if (options.edge === "top" || options.edge === "bottom") return "y";
  if (options.axis === undefined)
    throw new Error("A swipe names its axis, or the edge it starts from.");
  return options.axis;
}

/** +1 when travel into the box from `edge` is the axis's positive way. */
function inward(edge: SwipeEdge): 1 | -1 {
  return edge === "left" || edge === "top" ? 1 : -1;
}

function startsAtEdge(
  p: SwipePoint,
  box: SwipeBox,
  edge: SwipeEdge,
  width: number,
): boolean {
  switch (edge) {
    case "left":
      return p.x - box.left <= width;
    case "right":
      return box.left + box.width - p.x <= width;
    case "top":
      return p.y - box.top <= width;
    case "bottom":
      return box.top + box.height - p.y <= width;
  }
}

/**
 * One finger's swipe, recognised from its samples. Pure: the caller feeds it
 * points (from touch or pointer events, whichever it listens to) and acts on
 * what each returns. One tracker per gesture surface; `start` resets it.
 *
 * The swipe locks once the finger passes the slop: along the axis it is the
 * swipe, across it the swipe lets go for good (that finger is scrolling). A
 * release commits past {@link SWIPE_COMMIT_FRACTION} of the box, or on a
 * flick faster than {@link SWIPE_COMMIT_VELOCITY} in the direction travelled.
 */
export function createSwipeTracker(options: SwipeOptions) {
  const axis = swipeAxisOf(options);
  const sign = options.edge === undefined ? null : inward(options.edge);
  const edgeWidth = options.edgeWidth ?? DEFAULT_EDGE_WIDTH;

  let origin: SwipePoint | null = null;
  let extent = 0;
  let state: "idle" | "pending" | "swiping" | "rejected" = "idle";
  let samples: SwipePoint[] = [];

  const along = (p: SwipePoint) =>
    axis === "x" ? p.x - origin!.x : p.y - origin!.y;
  const across = (p: SwipePoint) =>
    axis === "x" ? p.y - origin!.y : p.x - origin!.x;
  /** The drawn offset: an edge swipe never travels back past its edge. */
  const offsetOf = (p: SwipePoint) => {
    const d = along(p);
    return sign === null ? d : sign * Math.max(0, sign * d);
  };
  const remember = (p: SwipePoint) => {
    samples.push(p);
    while (samples.length > 2 && p.t - samples[0]!.t > VELOCITY_WINDOW_MS)
      samples.shift();
  };

  return {
    /** A finger went down. Returns whether this swipe tracks it (an edge
     *  swipe ignores a touch that starts away from its edge). */
    start(p: SwipePoint, box: SwipeBox): boolean {
      samples = [];
      if (
        options.edge !== undefined &&
        !startsAtEdge(p, box, options.edge, edgeWidth)
      ) {
        origin = null;
        state = "idle";
        return false;
      }
      origin = p;
      extent = axis === "x" ? box.width : box.height;
      state = "pending";
      remember(p);
      return true;
    },

    move(p: SwipePoint): SwipeMove {
      if (origin === null || state === "idle" || state === "rejected")
        return { kind: "rejected" };
      remember(p);
      if (state === "pending") {
        const a = along(p);
        const c = across(p);
        if (Math.hypot(a, c) <= PRESS_SLOP)
          return {
            kind: "pending",
            leaning:
              Math.abs(a) > Math.abs(c) && (sign === null || sign * a > 0),
          };
        // Across the axis, or (an edge swipe) out past its own edge: not ours.
        if (Math.abs(c) >= Math.abs(a) || (sign !== null && sign * a <= 0)) {
          state = "rejected";
          return { kind: "rejected" };
        }
        state = "swiping";
      }
      return { kind: "swiping", offset: offsetOf(p) };
    },

    end(p: SwipePoint | null): SwipeEnd {
      const was = state;
      state = "idle";
      if (was !== "swiping" || origin === null) return { kind: "none" };
      if (p) remember(p);
      const last = samples[samples.length - 1]!;
      const offset = offsetOf(last);
      const first = samples[0]!;
      const dt = last.t - first.t;
      const velocity = dt > 0 ? (along(last) - along(first)) / dt : 0;
      const dir = Math.sign(offset);
      const far = Math.abs(offset) >= SWIPE_COMMIT_FRACTION * extent;
      const flick =
        Math.abs(offset) >= FLICK_MIN &&
        Math.sign(velocity) === dir &&
        Math.abs(velocity) >= SWIPE_COMMIT_VELOCITY;
      // A swipe reversed at the end (flicked back) cancels however far it went.
      const reversed =
        Math.sign(velocity) === -dir &&
        Math.abs(velocity) >= SWIPE_COMMIT_VELOCITY;
      // An edge swipe's speed counts only inward, as its offset does.
      const release: SwipeRelease = {
        offset,
        velocity:
          sign === null ? velocity : sign * Math.max(0, sign * velocity),
      };
      if (dir === 0 || reversed || !(far || flick))
        return { kind: "cancel", ...release };
      const direction: SwipeDirection =
        axis === "x" ? (dir > 0 ? "right" : "left") : dir > 0 ? "down" : "up";
      return { kind: "commit", direction, ...release };
    },
  };
}

export type SwipeTracker = ReturnType<typeof createSwipeTracker>;

/**
 * Whether one computed `touch-action` value lets the browser pan on `axis` —
 * the browser's own word for whose drags these are. An element that forbids
 * it (a dial, a slider, a canvas, a map — `none`, or `pan-y` for a sideways
 * drag) keeps those drags for itself: the browser never scrolls for them, and
 * a swipe must not take them either. Empty (no value computed) is `auto`.
 */
export function touchActionAllows(value: string, axis: "x" | "y"): boolean {
  const tokens = value.trim().split(/\s+/);
  if (
    tokens[0] === "" ||
    tokens.includes("auto") ||
    tokens.includes("manipulation")
  )
    return true;
  const pans =
    axis === "x"
      ? ["pan-x", "pan-left", "pan-right"]
      : ["pan-y", "pan-up", "pan-down"];
  return tokens.some((t) => pans.includes(t));
}
