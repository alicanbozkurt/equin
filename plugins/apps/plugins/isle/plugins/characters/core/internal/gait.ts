// The pose: joint angles for a walk phase or the idle breath; shared by every view.
//
// A walking leg is placed by its FOOT, not swung by an angle: while a foot is
// on the ground it travels back under the hip at exactly the pace the figure
// moves over the ground, and the knee follows (two-bone IK). An angle swung by
// a sine covers a fixed distance per step whatever the pace, so a figure moving
// faster than that slid over the ground (the hero, then at 2.6× a stroll, slid
// by half of every step).

import type { Look } from "./looks";
import { TAU } from "./draw-parts";

/** World px walked per full walk cycle (two steps) at height 1, at the stroll pace. */
export const STRIDE = 30;
/**
 * The pace (world px / s) STRIDE is drawn for: a villager's stroll. Faster,
 * the stride lengthens (and the cadence rises only a little) — as a person
 * moving faster takes longer steps, not just quicker ones.
 */
export const STROLL_SPEED = 46;
/** How much of a faster pace goes into a longer stride (the rest into cadence). */
const STRIDE_SHARE = 0.65;
/**
 * From this pace (× a stroll) a figure runs: its steps are far longer than its legs reach, so it
 * leaves the ground between them. Only a fright is that fast (a villager fleeing the werewolf);
 * the hero walks.
 */
export const JOG_PACE = 2.5;
/** A thigh's (and a shin's) length in world px at height 1: the unit the gait works in. */
export const LEG = 9.6;
/**
 * How much ground a px up the screen stands for: the island is seen from
 * above at an angle, so someone walking up or down the screen covers this
 * many px of ground per px of screen — and moves that much slower on screen.
 */
export const GROUND_DEPTH = 1.15;

/** A pace as a multiple of the stroll, in the steps a pose is drawn at. */
export function paceOf(speed: number | undefined): number {
  const pace = Math.max(1, (speed ?? STROLL_SPEED) / STROLL_SPEED);
  return Math.round(pace * 5) / 5;
}

/** The ground (px) one full cycle (two steps) covers, for a look at a pace. */
export function cycleLength(L: Look, pace: number): number {
  return STRIDE * L.h * (L.stride ?? 1) * Math.pow(pace, STRIDE_SHARE);
}

/** The ground (px) a move of (dx, dy) on screen covers. */
export function groundDistance(dx: number, dy: number): number {
  return Math.hypot(dx, dy * GROUND_DEPTH);
}

/** What the figure is doing: a walk phase p in [0,1) at a pace, or an idle breath b in [0,1) with a blink and a gaze. */
export type FigurePose =
  | {
      readonly mode: "walk";
      readonly p: number;
      /** × the stroll pace (see paceOf). */
      readonly pace: number;
      readonly blink: false;
      readonly gaze: 0;
    }
  | {
      readonly mode: "idle";
      readonly b: number;
      readonly blink: boolean;
      readonly gaze: number;
    };

export interface Gait {
  /** Thigh angle from straight down (forward +) and knee bend, per leg; [0] is the near one in a side view. */
  readonly legs: readonly { readonly th: number; readonly kn: number }[];
  readonly arms: readonly { readonly a: number; readonly el: number }[];
  /** The hip's height over the ground, in leg segments (LEG × the look's height). */
  readonly hip: number;
  /** Forward lean of the torso the movement adds, rad. */
  readonly lean: number;
  readonly breath: number;
  readonly sway: number;
  readonly lag: number;
  readonly hairLag: number;
}

/** The farthest ahead of (and behind) the hip a walking foot is planted, in leg segments. */
const WALK_REACH = 1.1;
/** A leg never locks dead straight (two segments of 1). */
const REACH = 1.985;
/** How much of a step the foot rolls heel to toe, in leg segments: ground the ankle does not have to travel. */
const ROLL = 0.3;

/** The thigh angle and knee bend that put the ankle at (fx forward, fy down) from the hip. */
function legTo(fx: number, fy: number): { th: number; kn: number } {
  const d = Math.min(REACH, Math.hypot(fx, fy));
  const kn = 2 * Math.acos(d / 2);
  return { th: Math.atan2(fx, fy) + kn / 2, kn };
}

const smoothstep = (s: number): number => s * s * (3 - 2 * s);
const frac = (x: number): number => ((x % 1) + 1) % 1;

export function gait(L: Look, pose: FigurePose): Gait {
  const sw = L.swing;
  if (pose.mode === "idle") {
    const b = Math.sin(pose.b * TAU);
    return {
      legs: [
        { th: 0.03, kn: 0.06 },
        { th: -0.03, kn: 0.06 },
      ],
      arms: [
        { a: 0.05 + b * 0.015, el: 0.18 },
        { a: -0.02 - b * 0.015, el: 0.2 },
      ],
      hip: Math.cos(0.03) + Math.cos(0.03),
      lean: 0,
      breath: b,
      sway: Math.sin(pose.b * TAU * 0.5) * 0.3,
      lag: 0,
      hairLag: b * 0.15,
    };
  }
  const p = pose.p;
  const jog = pose.pace >= JOG_PACE;
  // the cycle's ground in leg segments, and the share of it a foot spends on the ground
  const cycle = cycleLength(L, pose.pace) / (LEG * L.h);
  const duty = jog ? 0.24 : 0.62;
  // how far ahead of the hip the ankle lands, and how far behind it leaves: a walk's step is
  // even; a jog lands nearly under the body and pushes off far behind, the heel rising
  const travel = Math.max(0.2, duty * cycle - ROLL);
  // a brisk walk's step is as long as the legs allow (WALK_REACH each way): past that the foot
  // gives a little ground rather than the legs spinning
  const land = jog
    ? Math.min(0.5, travel * 0.34)
    : Math.min(WALK_REACH, travel / 2);
  const leave = Math.min(jog ? 0.9 : WALK_REACH, travel - land);
  const heel = jog ? 0.25 : 0;
  // the hip: a walk rises over the standing leg; a jog sinks onto it and flies between steps
  const hip = jog
    ? 1.91 - 0.05 * Math.cos(2 * TAU * (p - duty / 2))
    : Math.min(
        1.95,
        Math.sqrt(REACH * REACH - land * land) -
          0.02 +
          0.035 * (1 - Math.cos(2 * TAU * (p - 0.05))),
      );
  const leg = (q0: number) => {
    const q = frac(q0);
    if (q < duty) {
      const k = q / duty;
      const rise = heel * smoothstep(Math.max(0, (k - 0.55) / 0.45));
      return legTo(land - (land + leave) * k, hip - rise);
    }
    // in the air: carried forward, the heel kicked up behind first
    const s = (q - duty) / (1 - duty);
    const fx =
      -leave + (land + leave) * smoothstep(Math.pow(s, jog ? 0.75 : 1.1));
    const up = jog
      ? heel * (1 - s) * (1 - s) +
        0.5 * Math.pow(Math.sin(Math.PI * Math.pow(s, 0.72)), 0.9)
      : (0.2 + 0.12 * land) * Math.sin(Math.PI * Math.pow(s, 0.8));
    return legTo(fx, hip - up);
  };
  // an arm swings against its leg: back as the foot lands ahead
  const arm = (q: number) => {
    const c = Math.cos((q - 0.04) * TAU);
    return jog
      ? { a: -0.72 * sw * c - 0.1, el: 1.25 + 0.3 * sw * Math.max(0, -c) }
      : { a: -0.48 * sw * c, el: 0.22 + 0.42 * sw * Math.max(0, -c) };
  };
  return {
    legs: [leg(p), leg(p + 0.5)],
    arms: [arm(p), arm(p + 0.5)],
    hip,
    lean: jog ? 0.16 : 0.03,
    breath: 0,
    // the weight goes over the standing leg
    sway: -Math.cos((p - duty / 2) * TAU),
    lag: Math.sin((p - 0.12) * TAU * 2),
    hairLag: Math.sin((p - 0.15) * TAU * 2) * (jog ? 1.5 : 1),
  };
}
