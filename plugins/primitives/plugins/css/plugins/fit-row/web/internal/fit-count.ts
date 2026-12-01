/**
 * How many leading items a row of `budget` px shows: all of them when they fit
 * (and nothing else is hidden), else the longest run that fits beside the
 * count of the rest (`moreWidth`, one `gap` before it). At least one: the
 * first item is shown even when it alone overflows — a row never reads as a
 * bare count.
 *
 * `total` may exceed `widths.length`: items the caller knows of but does not
 * render are always counted, so the count shows even when every rendered item
 * fits.
 */
export function fitCount({
  widths,
  total,
  gap,
  moreWidth,
  budget,
}: {
  widths: readonly number[];
  total: number;
  gap: number;
  moreWidth: number;
  budget: number;
}): number {
  const n = widths.length;
  if (n === 0) return 0;
  const run = (k: number): number =>
    widths.slice(0, k).reduce((sum, w) => sum + w, 0) + gap * (k - 1);
  if (total <= n && run(n) <= budget) return n;
  for (let k = n; k > 1; k--) {
    if (run(k) + gap + moreWidth <= budget) return k;
  }
  return 1;
}
