// The werewolf: an upright, long-armed wolf on two digitigrade legs, in the
// villagers' ink and cel shading. Painted facing right with its feet at the
// origin, in world px; the caller mirrors it. Its legs are placed by their
// paws like the people's (gait.ts), so a planted paw stays on its ground.

import type { Ctx2D } from "@plugins/apps/plugins/isle/plugins/buildings/core";
import { mix } from "./colour";
import {
  capsule,
  ell,
  INK,
  limb,
  part,
  poly,
  smooth,
  softLine,
  TAU,
  type Path,
  type Point,
  type Seg,
} from "./draw-parts";

/** How it moves: standing, stalking, or bolting. */
export type WerewolfPace = "stand" | "prowl" | "run";

export interface WerewolfPose {
  readonly pace: WerewolfPace;
  /** Px of ground it has covered. */
  readonly phase: number;
  /** 0..1: how far into a howl — it stops, straightens and throws its head back. */
  readonly howl: number;
  /** The clock, seconds: its breath and its tail. */
  readonly t: number;
}

/** What its ink stays inside, round its feet, facing either way: [x0, y0, x1, y1]. */
export const WEREWOLF_BOX = [-44, -70, 44, 10] as const;

const FUR = "#66708a";
const FUR_DARK = "#454c62";
const FUR_PALE = "#a3abba";
const TROUSERS = "#80563f";
const CLAW = "#efe6cf";
const EYE = "#ffd84a";
const MOUTH = "#4a1c22";
const LW = 0.85;

/** Px of ground one full cycle (two steps) covers. */
const CYCLE = { stand: 28, prowl: 28, run: 96 } as const;
/** The share of a cycle a paw spends on the ground. */
const DUTY = { stand: 0.62, prowl: 0.62, run: 0.24 } as const;
const THIGH = 9.5;
const SHIN = 9.5;
/** From the hock (the raised heel) down to the ball of the paw. */
const HOCK: Point = [2.6, 6.2];
const SPINE = 16.5;
const UPPER = 10.5;
const FORE = 10;

const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;
const smoothstep = (s: number): number => s * s * (3 - 2 * s);
const frac = (x: number): number => ((x % 1) + 1) % 1;
const add = (a: Point, x: number, y: number): Point => [a[0] + x, a[1] + y];

interface Leg {
  readonly knee: Point;
  readonly hock: Point;
  readonly ball: Point;
  /** How far the paw is off the ground. */
  readonly up: number;
}

interface Arm {
  readonly elbow: Point;
  readonly hand: Point;
  /** The forearm's direction. */
  readonly dir: Point;
}

interface Skeleton {
  readonly hip: Point;
  readonly shoulder: Point;
  /** Unit vectors up the spine and out of the chest. */
  readonly up: Point;
  readonly front: Point;
  readonly legs: readonly [Leg, Leg];
  readonly arms: readonly [Arm, Arm];
  readonly head: Point;
  /** The snout's angle: 0 level, negative raised. */
  readonly tilt: number;
  /** 0..1: how open the jaw is. */
  readonly jaw: number;
  readonly run: number;
}

function skeleton(p: WerewolfPose): Skeleton {
  const run = p.pace === "run" ? 1 : 0;
  const moving = p.pace === "stand" ? 0 : 1 - p.howl;
  const cyc = frac(p.phase / CYCLE[p.pace]);
  const duty = DUTY[p.pace];
  const breath = Math.sin(p.t * 2.2);
  // the hip: a prowl dips between steps; a run sinks onto the paw and flies
  const hipH =
    22.6 +
    moving *
      (run
        ? 0.2 - 1.8 * Math.cos(2 * TAU * (cyc - duty / 2))
        : 0.5 * Math.cos(2 * TAU * (cyc - 0.05))) +
    p.howl * 1.5;
  const hip: Point = [-3 - p.howl * 1.5, -hipH];
  const travel = duty * CYCLE[p.pace];
  const land = run ? travel * 0.36 : travel / 2;
  const leave = travel - land;
  const leg = (q0: number, stance: number): Leg => {
    const q = frac(q0);
    let fx: number;
    let up: number;
    if (q < duty) {
      fx = land - travel * (q / duty);
      up = run ? 2.6 * smoothstep(Math.max(0, (q / duty - 0.5) / 0.5)) : 0;
    } else {
      const s = (q - duty) / (1 - duty);
      fx = -leave + travel * smoothstep(Math.pow(s, run ? 0.8 : 1.1));
      up = run
        ? 2.6 * (1 - s) * (1 - s) + 6.5 * Math.sin(Math.PI * Math.pow(s, 0.75))
        : 3.2 * Math.sin(Math.PI * Math.pow(s, 0.8));
    }
    // standing (and howling): the paws planted, one a little ahead
    fx = lerp(stance, fx, moving) + 3;
    up *= moving;
    // a lifted paw hangs back from the hock
    const hang = Math.min(1, up / 5) * 0.9;
    const c = Math.cos(hang);
    const s2 = Math.sin(hang);
    const toBall: Point = [
      HOCK[0] * c - HOCK[1] * s2,
      HOCK[0] * s2 + HOCK[1] * c,
    ];
    const ball: Point = [fx, -up];
    const hock: Point = [ball[0] - toBall[0], ball[1] - toBall[1]];
    // two-bone IK from the hip to the hock, the knee forward
    const dx = hock[0] - hip[0];
    const dy = hock[1] - hip[1];
    const d = Math.min((THIGH + SHIN) * 0.985, Math.hypot(dx, dy));
    const kn = 2 * Math.acos(d / (THIGH + SHIN));
    const th = Math.atan2(dx, dy) + kn / 2;
    const knee: Point = [
      hip[0] + Math.sin(th) * THIGH,
      hip[1] + Math.cos(th) * THIGH,
    ];
    const reach = d / (Math.hypot(dx, dy) || 1);
    const hk: Point = [hip[0] + dx * reach, hip[1] + dy * reach];
    return {
      knee,
      hock: hk,
      ball: [hk[0] + toBall[0], hk[1] + toBall[1]],
      up,
    };
  };
  // upright, its head carried forward; leaning into a run; drawn up tall in a howl
  const lean =
    lerp(p.pace === "stand" ? 0.1 : 0.18, 0.36, run) * (1 - p.howl) -
    0.14 * p.howl;
  const up: Point = [Math.sin(lean), -Math.cos(lean)];
  const front: Point = [Math.cos(lean), Math.sin(lean)];
  const spine = SPINE + breath * 0.35 * (1 - moving);
  const shoulder: Point = [hip[0] + up[0] * spine, hip[1] + up[1] * spine];
  const joint: Point = [
    shoulder[0] - up[0] * 3 + front[0] * 1.5,
    shoulder[1] - up[1] * 3 + front[1] * 1.5,
  ];
  const arm = (q: number, rest: number): Arm => {
    const c = Math.cos(q * TAU) * moving;
    // hands held ready in front; pumping in a run; thrown back and open in a howl
    const a = lerp(
      run ? 0.1 - 0.9 * c : rest - 0.32 * c,
      -0.3 - rest * 0.5,
      p.howl,
    );
    const el = lerp(run ? 0.95 : 0.7 + 0.1 * c, 0.55, p.howl);
    const elbow: Point = [
      joint[0] + Math.sin(a) * UPPER,
      joint[1] + Math.cos(a) * UPPER,
    ];
    const dir: Point = [Math.sin(a + el), Math.cos(a + el)];
    return {
      elbow,
      dir,
      hand: [elbow[0] + dir[0] * FORE, elbow[1] + dir[1] * FORE],
    };
  };
  const head: Point = [
    shoulder[0] + up[0] * lerp(3, 8, p.howl) + front[0] * lerp(8, 2.5, p.howl),
    shoulder[1] + up[1] * lerp(3, 8, p.howl) + front[1] * lerp(8, 2.5, p.howl),
  ];
  return {
    hip,
    shoulder,
    up,
    front,
    legs: [leg(cyc, 2.5), leg(cyc + 0.5, -3.5)],
    arms: [arm(cyc, 0.3), arm(cyc + 0.5, 0.55)],
    head,
    tilt: lerp(lerp(0.14, 0.08, run), -1.08, p.howl),
    jaw: Math.max(p.howl, run * 0.12),
    run,
  };
}

/** Where its eye is (px from its feet, facing right), for the glow in the dark. */
export function werewolfEye(pose: WerewolfPose): Point {
  const K = skeleton(pose);
  const c = Math.cos(K.tilt);
  const s = Math.sin(K.tilt);
  const [x, y] = EYE_AT;
  return [K.head[0] + x * c - y * s, K.head[1] + x * s + y * c];
}

/** The eye, in the head's own frame (the snout along +x). */
const EYE_AT: Point = [4.3, -2.9];

/** A row of fur spikes from a to b, pointing `out` px to the left of a → b. */
function spikes(a: Point, b: Point, n: number, out: number): Point[] {
  const pts: Point[] = [a];
  const nx = (b[1] - a[1]) / (Math.hypot(b[0] - a[0], b[1] - a[1]) || 1);
  const ny = -(b[0] - a[0]) / (Math.hypot(b[0] - a[0], b[1] - a[1]) || 1);
  for (let i = 0; i < n; i++) {
    const k0 = (i + 0.62) / n;
    const k1 = (i + 1) / n;
    const o = out * (0.75 + 0.25 * ((i * 7) % 3));
    pts.push(
      [lerp(a[0], b[0], k0) + nx * o, lerp(a[1], b[1], k0) + ny * o],
      [lerp(a[0], b[0], k1), lerp(a[1], b[1], k1)],
    );
  }
  return pts;
}

/** Three claws from `at`, along `dir`. */
function claws(g: Ctx2D, at: Point, dir: Point, len: number): void {
  const a = Math.atan2(dir[1], dir[0]);
  for (const da of [-0.5, 0, 0.5]) {
    const c = Math.cos(a + da);
    const s = Math.sin(a + da);
    const base: Point = [at[0] + c * 1.6, at[1] + s * 1.6];
    g.beginPath();
    g.moveTo(base[0] - s * 0.7, base[1] + c * 0.7);
    g.quadraticCurveTo(
      base[0] + c * len * 0.6 - s * 0.5,
      base[1] + s * len * 0.6 + c * 0.5,
      base[0] + c * len,
      base[1] + s * len + 0.5,
    );
    g.lineTo(base[0] + s * 0.7, base[1] - c * 0.7);
    g.closePath();
    g.fillStyle = CLAW;
    g.fill();
    g.strokeStyle = INK;
    g.lineWidth = 0.3;
    g.stroke();
  }
}

/** The soft ground shadow under it, its feet at the origin. */
export function paintWerewolfShadow(g: Ctx2D): void {
  g.save();
  g.fillStyle = "rgba(20,24,16,.26)";
  g.beginPath();
  g.ellipse(1, 0.6, 15, 4.4, 0, 0, TAU);
  g.fill();
  g.fillStyle = "rgba(20,24,16,.16)";
  g.beginPath();
  g.ellipse(1, 0.6, 9.5, 2.7, 0, 0, TAU);
  g.fill();
  g.restore();
}

/** Paints it facing right, its feet at the origin. */
export function paintWerewolf(g: Ctx2D, pose: WerewolfPose): void {
  const K = skeleton(pose);
  const { hip, shoulder, up, front } = K;
  /** A point of the torso: k up the spine (0 hip, 1 shoulder), n px out of the chest. */
  const at = (k: number, n: number): Point => [
    hip[0] + up[0] * SPINE * k + front[0] * n,
    hip[1] + up[1] * SPINE * k + front[1] * n,
  ];
  g.save();
  g.lineJoin = "round";

  // ---- tail: a thick brush, streaming out behind in a run
  const swish = Math.sin(pose.t * 2.6) * (1 - K.run * 0.6);
  const root = at(0.02, -4.2);
  const spine: Point[] = [
    root,
    add(root, lerp(-6.5, -8, K.run), lerp(1.8, -1.5, K.run) + swish * 0.4),
    add(root, lerp(-12.5, -15.5, K.run), lerp(0.2, -3, K.run) + swish * 1.1),
    add(root, lerp(-17, -22, K.run), lerp(-5.5, -4.5, K.run) + swish * 2.2),
  ];
  const widths = [3, 4.6, 4.3, 0.6];
  const upper: Point[] = [];
  const lower: Point[] = [];
  spine.forEach((c, i) => {
    const a = spine[Math.max(0, i - 1)]!;
    const b = spine[Math.min(spine.length - 1, i + 1)]!;
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const nx = -(b[1] - a[1]) / l;
    const ny = (b[0] - a[0]) / l;
    const w = widths[i]!;
    upper.push([c[0] + nx * w, c[1] + ny * w]);
    lower.unshift([c[0] - nx * w, c[1] - ny * w]);
  });
  const tail = smooth([...upper, ...lower]);
  part(g, tail, FUR, { off: 1, lw: LW });
  g.save();
  g.beginPath();
  tail(g);
  g.clip();
  const tip = spine[3]!;
  g.fillStyle = FUR_PALE;
  g.beginPath();
  g.ellipse(tip[0] + 1.5, tip[1] + 0.5, 6, 4.6, 0, 0, TAU);
  g.fill();
  g.restore();

  // ---- arms and legs: each ONE inked shape
  const joint = at(1 - 3 / SPINE, 1.5);
  const drawArm = (arm: Arm, far: boolean, body?: Path): void => {
    const fur = far ? FUR_DARK : FUR;
    const h = arm.hand;
    const palm: Point = [h[0] + arm.dir[0] * 1.6, h[1] + arm.dir[1] * 1.6];
    claws(g, palm, arm.dir, 3.6);
    const segs: Seg[] = [
      {
        p: ell(palm[0], palm[1], 3.1, 2.5, Math.atan2(arm.dir[1], arm.dir[0])),
        c: far ? mix(FUR_DARK, -0.1) : FUR_DARK,
      },
      { p: capsule(arm.elbow[0], arm.elbow[1], h[0], h[1], 2.6, 2.1), c: fur },
      {
        p: capsule(joint[0], joint[1], arm.elbow[0], arm.elbow[1], 3.5, 2.6),
        c: fur,
      },
      // a tuft at the elbow
      {
        p: poly(
          spikes(
            add(arm.elbow, -arm.dir[0] * 2.4, -arm.dir[1] * 2.4),
            add(arm.elbow, arm.dir[0] * 2.2, arm.dir[1] * 2.2),
            2,
            -3,
          ),
        ),
        c: fur,
      },
    ];
    limb(
      g,
      segs,
      body
        ? { off: 0.8, lw: LW, merge: { at: joint, r: 5.2, body }, lit: [body] }
        : { off: 0.8, lw: LW },
    );
  };
  const drawLeg = (l: Leg, far: boolean): void => {
    const fur = far ? FUR_DARK : FUR;
    const cloth = far ? mix(TROUSERS, -0.24) : TROUSERS;
    const toe: Point = [l.ball[0] + 2.2, l.ball[1] - 0.9 + l.up * 0.12];
    claws(g, add(toe, 1.4, 0.7), [1, 0.25 + Math.min(1, l.up / 5) * 0.8], 2.2);
    const kd: Point = [
      (l.hock[0] - l.knee[0]) / SHIN,
      (l.hock[1] - l.knee[1]) / SHIN,
    ];
    const segs: Seg[] = [
      { p: ell(toe[0], toe[1], 3.5, 1.9), c: fur },
      {
        p: capsule(l.hock[0], l.hock[1], l.ball[0], l.ball[1] - 1.4, 2.1, 1.9),
        c: fur,
      },
      { p: capsule(l.knee[0], l.knee[1], l.hock[0], l.hock[1], 3, 2), c: fur },
      { p: capsule(hip[0], hip[1], l.knee[0], l.knee[1], 4.4, 3.5), c: cloth },
      // the trousers' torn hem, below the knee
      {
        p: poly(
          spikes(
            [l.knee[0] + kd[1] * 3.6, l.knee[1] - kd[0] * 3.6],
            [l.knee[0] - kd[1] * 3.6, l.knee[1] + kd[0] * 3.6],
            3,
            3.6,
          ),
        ),
        c: cloth,
      },
    ];
    if (!far)
      segs.push({
        p: smooth([
          add(hip, -4.6, -3.2),
          add(hip, 4.4, -3.2),
          add(hip, 4.6, 1.8),
          add(hip, -4.6, 2),
        ]),
        c: TROUSERS,
      });
    limb(g, segs, { off: 0.8, lw: LW });
  };
  drawArm(K.arms[1], true);
  drawLeg(K.legs[1], true);
  drawLeg(K.legs[0], false);

  // ---- the mane down its back, then the torso over its roots
  part(
    g,
    poly([
      ...spikes(at(1.2, -3), at(0.3, -4.6), 5, -3.8),
      at(0.5, -2),
      at(1.1, 1),
    ]),
    FUR_DARK,
    { off: 0.8, lw: LW },
  );
  const torso = smooth([
    at(1.1, -2.5),
    at(0.98, -6.3),
    at(0.6, -6.2),
    at(0.22, -5.6),
    at(-0.06, -5),
    at(-0.1, 0),
    at(-0.04, 4.6),
    at(0.32, 4),
    at(0.72, 7.8),
    at(1, 6.6),
    at(1.14, 2),
  ]);
  part(g, torso, FUR, { off: 1.4, lw: LW });
  // the pale chest and belly, and a tuft where the chest is deepest
  g.save();
  g.beginPath();
  torso(g);
  g.clip();
  g.fillStyle = FUR_PALE;
  g.globalAlpha = 0.85;
  g.beginPath();
  poly([
    at(1.02, 7.5),
    at(0.9, 3.4),
    at(0.74, 4.6),
    at(0.66, 2.6),
    at(0.5, 4),
    at(0.4, 1.8),
    at(0.2, 3),
    at(-0.08, 1.5),
    at(-0.1, 9),
    at(0.7, 10),
  ])(g);
  g.fill();
  g.restore();

  // ---- head: far ear, neck, ruff, jaw, skull, near ear, face
  const c = Math.cos(K.tilt);
  const s = Math.sin(K.tilt);
  /** A point of the head: x along the snout, y down, turned by its tilt. */
  const hd = (x: number, y: number): Point => [
    K.head[0] + x * c - y * s,
    K.head[1] + x * s + y * c,
  ];
  const hpts = (pts: readonly Point[]): Point[] =>
    pts.map(([x, y]) => hd(x, y));
  // the ears lie back in a howl
  const lay = pose.howl * 0.55 + K.run * 0.4;
  const ear = (dx: number, dy: number): Point[] => {
    const tx = -4.6 - Math.sin(lay) * 6;
    const ty = -15 + (1 - Math.cos(lay)) * 7;
    return hpts([
      [-4.4 + dx, -4.6 + dy],
      [tx + dx, ty + dy],
      [0.4 + dx, -6.2 + dy],
    ]);
  };
  part(g, poly(ear(2.6, 0.5)), FUR_DARK, { off: 0.6, lw: LW });
  limb(
    g,
    [
      {
        p: capsule(
          shoulder[0] - up[0] * 1.5 + front[0] * 1.5,
          shoulder[1] - up[1] * 1.5 + front[1] * 1.5,
          K.head[0] - c * 1.5,
          K.head[1] - s * 1.5,
          6.4,
          5.2,
        ),
        c: FUR,
      },
    ],
    {
      off: 0.9,
      lw: LW,
      merge: { at: at(0.95, 1), r: 8.5, body: torso },
      lit: [torso],
    },
  );
  // the ruff under the jaw and behind the cheek
  part(
    g,
    poly([
      ...hpts(spikes([-6.2, -3], [-3.4, 6.6], 3, -3.6)),
      ...hpts(spikes([-3.4, 6.6], [3.2, 4.4], 2, -2.6)),
      hd(1, 0),
      hd(-3, -3),
    ]),
    FUR_DARK,
    { off: 0.7, lw: LW },
  );
  // the lower jaw, dropping from its hinge; the mouth shows dark behind it
  const drop = K.jaw * 0.62;
  const jc = Math.cos(drop);
  const js = Math.sin(drop);
  const jw = (x: number, y: number): Point => {
    const rx = x - 2.5;
    const ry = y - 2.2;
    return hd(2.5 + rx * jc - ry * js, 2.2 + rx * js + ry * jc);
  };
  if (K.jaw > 0.05) {
    g.beginPath();
    poly([hd(3, 1.4), hd(14.4, 1), jw(13.6, 2.6), jw(3, 3.4)])(g);
    g.fillStyle = MOUTH;
    g.fill();
  }
  part(
    g,
    smooth([
      jw(1.4, 1.6),
      jw(13.6, 2),
      jw(14.4, 3.2),
      jw(8.5, 4.7),
      jw(1.6, 5),
    ]),
    mix(FUR_PALE, -0.12),
    { off: 0.6, lw: LW },
  );
  const fang = (p0: Point, p1: Point, p2: Point): void => {
    g.beginPath();
    g.moveTo(p0[0], p0[1]);
    g.lineTo(p1[0], p1[1]);
    g.lineTo(p2[0], p2[1]);
    g.closePath();
    g.fillStyle = "#f6f0de";
    g.fill();
    g.strokeStyle = INK;
    g.lineWidth = 0.28;
    g.stroke();
  };
  if (K.jaw > 0.05) fang(jw(10.2, 2.2), jw(11, -0.4), jw(11.9, 2.2));
  const skull = smooth(
    hpts([
      [-6.6, -0.6],
      [-5.2, -6.2],
      [0, -7.4],
      [5, -5.4],
      [8.5, -3.3],
      [14.4, -2.5],
      [16.4, -0.9],
      [15.6, 1.3],
      [8.5, 2.1],
      [3, 4.1],
      [-3, 5],
      [-6.4, 3],
    ]),
  );
  part(g, skull, FUR, { off: 1, lw: LW });
  // the pale underside of the muzzle
  g.save();
  g.beginPath();
  skull(g);
  g.clip();
  g.fillStyle = FUR_PALE;
  g.globalAlpha = 0.8;
  g.beginPath();
  smooth(
    hpts([
      [7, -0.3],
      [17, -0.2],
      [17, 3],
      [6, 3.4],
      [1.5, 5.5],
      [1, 2.4],
    ]),
  )(g);
  g.fill();
  g.restore();
  // fangs from the upper jaw
  fang(hd(12.4, 1.2), hd(13.1, 3.6), hd(13.9, 1.1));
  fang(hd(9.2, 1.7), hd(9.8, 3.4), hd(10.5, 1.6));
  part(g, poly(ear(0, 0)), FUR, { off: 0.7, lw: LW });
  g.beginPath();
  poly(
    hpts([
      [-3.2, -6.2],
      [-4.3 - Math.sin(lay) * 4.4, -12.4 + (1 - Math.cos(lay)) * 5],
      [-1, -6.9],
    ]),
  )(g);
  g.fillStyle = "#3b3344";
  g.fill();
  // nose
  g.beginPath();
  ell(...hd(16, -1.5), 1.7, 1.35, K.tilt)(g);
  g.fillStyle = "#1e1a1c";
  g.fill();
  // the eye: a slanted yellow almond under a heavy brow, narrowed in a howl
  const e = EYE_AT;
  const open = 1 - pose.howl * 0.55;
  if (open > 0.05) {
    const [e0x, e0y] = hd(e[0] - 2.1, e[1] + 0.7);
    const [e1x, e1y] = hd(e[0] + 2.4, e[1] - 0.5);
    const [ctx, cty] = hd(e[0] + 0.2, e[1] - 2 * open);
    const [cbx, cby] = hd(e[0] + 0.4, e[1] + 1.5 * open);
    g.beginPath();
    g.moveTo(e0x, e0y);
    g.quadraticCurveTo(ctx, cty, e1x, e1y);
    g.quadraticCurveTo(cbx, cby, e0x, e0y);
    g.fillStyle = EYE;
    g.fill();
    g.strokeStyle = INK;
    g.lineWidth = 0.35;
    g.stroke();
    g.beginPath();
    ell(...hd(e[0] + 0.5, e[1] - 0.1), 0.45, 0.85 * open, K.tilt)(g);
    g.fillStyle = "#231a12";
    g.fill();
  }
  softLine(g, hd(1.6, -3.4), hd(4, -5.4), hd(7.4, -3.6), 0.85, 0.9);
  // the line of the mouth
  softLine(g, hd(15.4, 1.2), hd(10, 2.4), hd(4.4, 2.2), 0.5, 0.45);

  drawArm(K.arms[0], false, torso);
  g.restore();
}
