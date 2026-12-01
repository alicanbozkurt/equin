import { useEffect, useId, useSyncExternalStore } from "react";

/**
 * Floating controls resting over the viewport's bottom edge (the phone action
 * button), and how much of it each covers: a page-wide set, so a stack
 * anchored to the bottom (the toasts) sits above every one of them without
 * naming any.
 */
const reserves = new Map<string, number>();
const listeners = new Set<() => void>();

function changed(): void {
  for (const l of listeners) l();
}

function subscribe(cb: () => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

function tallest(): number {
  let max = 0;
  for (const px of reserves.values()) max = Math.max(max, px);
  return max;
}

/**
 * Reserve the bottom `px` of the viewport (measured from its bottom edge, the
 * home bar included) while mounted: a floating control resting there covers
 * it. `0` reserves nothing (the control moved to the top half, or hid).
 */
export function useReserveBottom(px: number): void {
  const id = useId();
  useEffect(() => {
    if (px <= 0) return;
    reserves.set(id, px);
    changed();
    return () => {
      reserves.delete(id);
      changed();
    };
  }, [id, px]);
}

/**
 * How much of the viewport's bottom edge floating controls cover right now
 * (the largest reservation, px; `0` when none): what a stack anchored to the
 * bottom keeps clear of.
 */
export function useBottomReserve(): number {
  return useSyncExternalStore(subscribe, tallest, () => 0);
}
