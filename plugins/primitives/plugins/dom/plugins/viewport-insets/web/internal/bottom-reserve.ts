import { useEffect, useId, useSyncExternalStore } from "react";

/**
 * What stands on or floats over the viewport's bottom edge, and how much of
 * it each covers — a page-wide set, so what must clear it reads the largest
 * without naming anyone:
 *
 * - `surface` — a panel standing on the bottom edge (a bottom sheet at rest,
 *   ui-kit's `DetentSheet`): part of the page, its first row as live as the
 *   rest. A floating control (the phone action button) rests above it.
 * - `control` — a control floating over the edge (the phone action button).
 *   Nothing floats above it but the stacks (the toasts), which clear both.
 */
export type BottomReserver = "surface" | "control";

/** What a reader clears: `all` (a stack — the toasts), or the `surface`s alone (a floating control). */
export type BottomReserveScope = "all" | "surface";

const reserves = new Map<string, { kind: BottomReserver; px: number }>();
const listeners = new Set<() => void>();

function changed(): void {
  for (const l of listeners) l();
}

function subscribe(cb: () => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

function tallest(scope: BottomReserveScope): number {
  let max = 0;
  for (const r of reserves.values())
    if (scope === "all" || r.kind === scope) max = Math.max(max, r.px);
  return max;
}

const tallestOf = {
  all: () => tallest("all"),
  surface: () => tallest("surface"),
} satisfies Record<BottomReserveScope, () => number>;

/**
 * Reserve the bottom `px` of the viewport (measured from its bottom edge, the
 * home bar included) while mounted, as a `kind` (a surface standing there, or
 * a control floating over it). `0` reserves nothing (the control moved to the
 * top half or hid; the sheet has no box, or does not stand on the edge).
 */
export function useReserveBottom(kind: BottomReserver, px: number): void {
  const id = useId();
  useEffect(() => {
    if (px <= 0) return;
    reserves.set(id, { kind, px });
    changed();
    return () => {
      reserves.delete(id);
      changed();
    };
  }, [id, kind, px]);
}

/**
 * How much of the viewport's bottom edge is covered right now (the largest
 * reservation in `scope`, px; `0` when none): `all` for a stack anchored to
 * the bottom (the toasts), `surface` for a floating control that rests above
 * whatever stands there.
 */
export function useBottomReserve(scope: BottomReserveScope): number {
  return useSyncExternalStore(subscribe, tallestOf[scope], () => 0);
}
