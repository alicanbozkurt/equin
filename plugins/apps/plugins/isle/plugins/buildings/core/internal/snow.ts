// Snow lying on a building (`PaintState.snow`): a blanket over a roof plane, a
// crown on a dome or a tent, a little cap on a ledge. Painted over the
// finished surface in the same hand as the rest — an off-white wash the
// covering shows faintly through, cool blue where it turns from the light, a
// broken ink line along its lip.
//
// Snow draws its randomness from a stream of its OWN, seeded from where it
// lies — never from the building's `rnd`: a building must paint the very same
// picture under its snow as without it.

import { mulberry32 } from "@plugins/packages/plugins/seeded-random/core";
import type { Box, Ctx2D } from "../spec";
import type { Rnd } from "./colour";
import { bbox, poly, type Pt } from "./draw";
import { withinProjection } from "./projection-scope";

/** Fresh snow in the light, and where it turns from it. */
const LIT = "246,248,250";
const SHADE = "150,172,208";
const LIP = "96,116,156";

const streamAt = (box: Box): Rnd =>
  mulberry32(
    (Math.round(box[0] * 7) * 73856093) ^
      (Math.round(box[1] * 7) * 19349663) ^
      (Math.round(box[2] * 7) * 83492791) ^
      (Math.round(box[3] * 7) * 2971215073),
  );

export interface SnowCoverOptions {
  /**
   * The edge the snow stops short of (the eave: the covering shows along it,
   * under the snow's lip). Default: the polygon's lowest edge. `null`: the
   * snow covers the polygon to every edge.
   */
  readonly eave?: readonly [Pt, Pt] | null;
  /** How far short of the eave the lip stops, px (default 3.5). */
  readonly lip?: number;
  /** How thick the blanket is, 0..1 (default 1; less: the covering shows more). */
  readonly thick?: number;
}

/** The lowest edge of `pts` (the one whose middle is furthest down). */
function lowestEdge(pts: readonly Pt[]): number {
  let best = 0;
  let by = -Infinity;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i]!;
    const b = pts[(i + 1) % pts.length]!;
    const my = (a[1] + b[1]) / 2;
    if (my > by) {
      by = my;
      best = i;
    }
  }
  return best;
}

/** The edge of `pts` nearest to the segment `e`. */
function edgeNear(pts: readonly Pt[], e: readonly [Pt, Pt]): number {
  const mx = (e[0][0] + e[1][0]) / 2;
  const my = (e[0][1] + e[1][1]) / 2;
  let best = 0;
  let bd = Infinity;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i]!;
    const b = pts[(i + 1) % pts.length]!;
    const d = Math.hypot((a[0] + b[0]) / 2 - mx, (a[1] + b[1]) / 2 - my);
    if (d < bd) {
      bd = d;
      best = i;
    }
  }
  return best;
}

/** The snow's washes inside the current clip, over `box`: body, shade toward the lower right, drifts, sparkle. */
function washes(g: Ctx2D, box: Box, r: Rnd, thick: number): void {
  const [x0, y0, x1, y1] = box;
  const w = Math.max(1, x1 - x0);
  const h = Math.max(1, y1 - y0);
  g.fillStyle = `rgba(${LIT},${0.9 * thick})`;
  g.fillRect(x0 - 2, y0 - 2, w + 4, h + 4);
  // it turns from the light toward the lower right
  const sh = g.createLinearGradient(x0, y0, x0 + w * 0.55, y1);
  sh.addColorStop(0, `rgba(${SHADE},0)`);
  sh.addColorStop(0.55, `rgba(${SHADE},${0.1 * thick})`);
  sh.addColorStop(1, `rgba(${SHADE},${0.42 * thick})`);
  g.fillStyle = sh;
  g.fillRect(x0 - 2, y0 - 2, w + 4, h + 4);
  // soft hollows and drifts, the way a wash pools
  const n = Math.min(40, Math.max(3, (w * h) / 260));
  for (let i = 0; i < n; i++) {
    const cool = r() < 0.55;
    g.fillStyle = cool
      ? `rgba(${SHADE},${(0.1 + r() * 0.14) * thick})`
      : `rgba(255,255,255,${0.35 + r() * 0.4})`;
    g.beginPath();
    g.ellipse(
      x0 + r() * w,
      y0 + r() * h,
      4 + r() * 9,
      1.2 + r() * 2.2,
      (r() - 0.5) * 0.5,
      0,
      7,
    );
    g.fill();
  }
}

/**
 * A blanket of snow over the roof plane `pts` (a kit face's points, or any
 * polygon): it stops a little short of the eave in a soft uneven lip, with the
 * lip's shadow on the covering below it. Call it after the covering is
 * painted and before the plane's shade and ink.
 */
function cover(g: Ctx2D, pts: readonly Pt[], o: SnowCoverOptions = {}): void {
  if (pts.length < 3) return;
  const box = bbox(pts);
  const r = streamAt(box);
  const thick = o.thick ?? 1;
  const lip = o.lip ?? 3.5;
  const ei =
    o.eave === null ? -1 : o.eave ? edgeNear(pts, o.eave) : lowestEdge(pts);
  // the centre, to know which way is into the plane
  let cx = 0;
  let cy = 0;
  for (const [x, y] of pts) {
    cx += x / pts.length;
    cy += y / pts.length;
  }
  const edge: Pt[] = [];
  const out: Pt[] = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i]!;
    out.push(a);
    if (i !== ei) continue;
    const b = pts[(i + 1) % pts.length]!;
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    let nx = -(b[1] - a[1]) / L;
    let ny = (b[0] - a[0]) / L;
    if ((cx - a[0]) * nx + (cy - a[1]) * ny < 0) {
      nx = -nx;
      ny = -ny;
    }
    // the lip: the eave edge drawn back into the plane, unevenly
    out.pop();
    const steps = Math.max(2, Math.round(L / 7));
    for (let k = 0; k <= steps; k++) {
      const t = k / steps;
      const d = lip * (0.45 + r() * 0.9);
      const p: Pt = [
        a[0] + (b[0] - a[0]) * t + nx * d,
        a[1] + (b[1] - a[1]) * t + ny * d,
      ];
      edge.push(p);
      out.push(p);
    }
  }
  // (the blanket follows the plane the kit or the painter already placed)
  withinProjection(g, () => {
    g.save();
    poly(g, pts);
    g.clip();
    if (edge.length) {
      // the lip's shadow on the covering under it
      g.strokeStyle = `rgba(${LIP},${0.38 * thick})`;
      g.lineWidth = 2.6;
      g.lineJoin = "round";
      g.beginPath();
      edge.forEach(([x, y], i) =>
        i === 0 ? g.moveTo(x, y + 1.6) : g.lineTo(x, y + 1.6),
      );
      g.stroke();
    }
    g.beginPath();
    out.forEach(([x, y], i) => (i === 0 ? g.moveTo(x, y) : g.lineTo(x, y)));
    g.closePath();
    g.clip();
    washes(g, box, r, thick);
    g.restore();
    if (edge.length) {
      // a broken pen line along the lip
      g.save();
      g.strokeStyle = "rgba(60,70,98,.5)";
      g.lineWidth = 0.8;
      g.lineCap = "round";
      for (let i = 1; i < edge.length; i++) {
        if (r() < 0.38) continue;
        const a = edge[i - 1]!;
        const b = edge[i]!;
        g.beginPath();
        g.moveTo(a[0], a[1]);
        g.lineTo(b[0], b[1]);
        g.stroke();
      }
      g.restore();
    }
  });
}

export interface SnowCrownOptions {
  /** How far down the shape the snow reaches, as a part of its height (default 0.45). */
  readonly reach?: number;
  /** How much lower the snow hangs in the middle than at the sides, as a part of the height (default 0.08; negative: it sags at the sides). */
  readonly sag?: number;
  readonly thick?: number;
}

/**
 * Snow on the top of a rounded or pointed shape — a dome, a cap, a tent, a
 * globe, a cone: `path` traces the shape (as its painter does), `box` is its
 * box. The snow lies on its upper part down to an uneven line.
 */
function crown(
  g: Ctx2D,
  path: () => void,
  box: Box,
  o: SnowCrownOptions = {},
): void {
  const [x0, y0, x1, y1] = box;
  const w = x1 - x0;
  const h = y1 - y0;
  if (w <= 0 || h <= 0) return;
  const r = streamAt(box);
  const thick = o.thick ?? 1;
  const reach = o.reach ?? 0.45;
  const sag = o.sag ?? 0.08;
  const steps = Math.max(4, Math.round(w / 7));
  const line: Pt[] = [];
  for (let k = 0; k <= steps; k++) {
    const t = k / steps;
    line.push([
      x0 - 1 + (w + 2) * t,
      y0 +
        h * (reach + sag * Math.sin(t * Math.PI) - sag / 2) +
        (r() - 0.5) * Math.min(5, h * 0.12),
    ]);
  }
  withinProjection(g, () => {
    g.save();
    path();
    g.clip();
    g.strokeStyle = `rgba(${LIP},${0.34 * thick})`;
    g.lineWidth = 2.6;
    g.lineJoin = "round";
    g.beginPath();
    line.forEach(([x, y], i) =>
      i === 0 ? g.moveTo(x, y + 1.6) : g.lineTo(x, y + 1.6),
    );
    g.stroke();
    g.beginPath();
    g.moveTo(x0 - 2, y0 - 2);
    for (const [x, y] of line) g.lineTo(x, y);
    g.lineTo(x1 + 2, y0 - 2);
    g.closePath();
    g.clip();
    washes(g, [x0, y0, x1, y0 + h * (reach + Math.abs(sag))], r, thick);
    g.restore();
    g.save();
    path();
    g.clip();
    g.strokeStyle = "rgba(60,70,98,.5)";
    g.lineWidth = 0.8;
    g.lineCap = "round";
    for (let i = 1; i < line.length; i++) {
      if (r() < 0.38) continue;
      const a = line[i - 1]!;
      const b = line[i]!;
      g.beginPath();
      g.moveTo(a[0], a[1]);
      g.lineTo(b[0], b[1]);
      g.stroke();
    }
    g.restore();
  });
}

/**
 * A little mound of snow lying on a level ledge from `x0` to `x1` at height
 * `y` — a ridge, a sill, a chimney's top, a crate, a rail: `h` px high at its
 * middle (default 3.2). It rises above the ledge, so it must stay inside the
 * building's footprint.
 */
function cap(g: Ctx2D, x0: number, x1: number, y: number, h = 3.2): void {
  const w = x1 - x0;
  if (w <= 1) return;
  const r = streamAt([x0, y, x1, y + h]);
  const steps = Math.max(2, Math.round(w / 6));
  const top: Pt[] = [];
  for (let k = 0; k <= steps; k++) {
    const t = k / steps;
    const edge = Math.sin(t * Math.PI) ** 0.5;
    top.push([x0 + w * t, y - h * edge * (0.75 + r() * 0.45)]);
  }
  g.save();
  g.beginPath();
  g.moveTo(x0, y + 0.6);
  for (const [x, yy] of top) g.lineTo(x, yy);
  g.lineTo(x1, y + 0.6);
  g.closePath();
  g.fillStyle = `rgba(${LIT},.96)`;
  g.fill();
  g.clip();
  // its shaded right end and underside
  const sh = g.createLinearGradient(x0, y - h, x1, y);
  sh.addColorStop(0, `rgba(${SHADE},0)`);
  sh.addColorStop(1, `rgba(${SHADE},.5)`);
  g.fillStyle = sh;
  g.fillRect(x0, y - h * 1.4, w, h * 1.4 + 1);
  g.restore();
  g.save();
  g.strokeStyle = "rgba(60,70,98,.5)";
  g.lineWidth = 0.8;
  g.lineCap = "round";
  for (let i = 1; i < top.length; i++) {
    if (r() < 0.3) continue;
    const a = top[i - 1]!;
    const b = top[i]!;
    g.beginPath();
    g.moveTo(a[0], a[1]);
    g.lineTo(b[0], b[1]);
    g.stroke();
  }
  g.restore();
}

/**
 * Snow lying on a building, for `paint` to lay when `PaintState.snow` is set:
 * `cover` (a blanket over a roof plane), `crown` (the top of a dome, a cap, a
 * tent), `cap` (a mound on a level ledge). Namespaced.
 */
export const snow = { cover, crown, cap } as const;
