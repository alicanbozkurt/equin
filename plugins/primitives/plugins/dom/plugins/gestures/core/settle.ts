/**
 * How far ahead (ms) a released drag is projected along its velocity before
 * the nearest resting place is picked: a flick carries past the nearest one
 * the way a thrown sheet does, a slow release settles where it is.
 */
export const SETTLE_PROJECTION_MS = 220;

/**
 * The resting place a dragged surface settles at once released (a sheet's
 * detents, a carousel's cards): the one nearest to where the release,
 * carried on by its velocity for {@link SETTLE_PROJECTION_MS}, would land.
 * `rests` and `at` are positions on one axis (px), `velocity` px/ms along
 * it — the {@link SwipeRelease} a swipe hands over, applied by the caller to
 * where the drag started. Answers the index into `rests`; ties go to the
 * earlier one. Throws on no rest at all (a surface with nowhere to settle is
 * a wiring bug).
 */
export function settleIndex(
  rests: readonly number[],
  at: number,
  velocity: number,
): number {
  if (rests.length === 0)
    throw new Error("settleIndex: a surface settles somewhere — no rest given");
  const projected = at + velocity * SETTLE_PROJECTION_MS;
  let best = 0;
  for (let i = 1; i < rests.length; i++) {
    if (Math.abs(rests[i]! - projected) < Math.abs(rests[best]! - projected))
      best = i;
  }
  return best;
}
