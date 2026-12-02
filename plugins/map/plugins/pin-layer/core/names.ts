/**
 * Which pin names fit on screen at rest: a name is drawn only where it covers
 * no other name and no other pin, so names never bury the map or each other.
 * Pure: boxes in, the ids whose name is drawn out.
 */
import type { HitBox } from "./plan";

/** A name that would be drawn beside its pin, with the box its text takes. */
export interface NameCandidate {
  /** The pin's item id. */
  id: string;
  left: number;
  top: number;
  width: number;
  height: number;
  /** The pin's stacking: a higher pin's name is placed first. */
  z: number;
}

type Rect = Pick<HitBox, "left" | "top" | "width" | "height">;

function overlaps(a: Rect, b: Rect): boolean {
  return (
    a.left < b.left + b.width &&
    b.left < a.left + a.width &&
    a.top < b.top + b.height &&
    b.top < a.top + a.height
  );
}

/**
 * Greedy, most important pin first (highest `z`; ties to the later
 * candidate, drawn on top): a name is kept when its box overlaps no kept name
 * and no mark but its own pin's. Deterministic for a given input.
 */
export function placeNames(
  names: readonly NameCandidate[],
  marks: readonly HitBox[],
): Set<string> {
  const order = names
    .map((n, i) => ({ n, i }))
    .sort((a, b) => b.n.z - a.n.z || b.i - a.i);
  const kept: NameCandidate[] = [];
  const out = new Set<string>();
  for (const { n } of order) {
    if (kept.some((k) => overlaps(k, n))) continue;
    if (marks.some((m) => m.id !== n.id && overlaps(m, n))) continue;
    kept.push(n);
    out.add(n.id);
  }
  return out;
}
