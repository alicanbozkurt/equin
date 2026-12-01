import type { SectionCount } from "./types";

/** What {@link windowsSurface} reads off a section. */
interface CountedSection {
  count: SectionCount;
  entries: readonly unknown[];
  /** A nested section's count already rolls up into its root's. */
  nesting?: { depth: number } | null;
}

/**
 * Whether a view windows its rows: decided ONCE for the whole surface, on
 * every row its sections hold, against the view's threshold — never per
 * section. A section's own count let a grouped surface of any size mount
 * every row (the Sonata library: four source sections of ≤ 37 cards, 65
 * cards ≈ 16k fibers mounted for ~15 on screen). When it windows, every
 * section's body windows; headers stay mounted (a window is always within
 * one section).
 *
 * A section counts as its `count` (a sectioned live read's exact server
 * count, known from the groups read before its rows land), or its entries
 * when more are drawn. Counting only the rows loaded so far flipped the
 * decision mid-load — the library's sections land one read after another,
 * crossing the threshold on the second — and the flip remounted every
 * section's rows from a plain grid into a window.
 */
export function windowsSurface(
  sections: readonly CountedSection[],
  threshold: number,
): boolean {
  let n = 0;
  for (const s of sections) {
    if ((s.nesting?.depth ?? 0) > 0) continue;
    n += Math.max(s.count.n, s.entries.length);
    if (n > threshold) return true;
  }
  return false;
}
