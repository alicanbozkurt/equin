import { useMemo, useSyncExternalStore } from "react";

/** Where the button docks: the top-left of the slot a phone tab bar keeps for it. */
export interface DockPoint {
  left: number;
  top: number;
}

/**
 * The slot a `PhoneTabBar` on screen keeps for the button at its end, by
 * owner (each bar's `useId`), newest last. Page-wide like the button itself:
 * the bar is drawn inside an app, the button over every app. A bar that is
 * not drawn (its tab kept alive behind another) withdraws its slot, so only
 * a bar on screen docks the button.
 */
const docks = new Map<string, DockPoint>();
const listeners = new Set<() => void>();

function changed(): void {
  for (const l of listeners) l();
}

/** The newest slot as a string, so an unchanged slot is an unchanged snapshot. */
function newestKey(): string | null {
  const at = [...docks.values()].at(-1);
  return at ? `${at.left},${at.top}` : null;
}

function subscribe(cb: () => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

/** Publish (or, `null`, withdraw) the slot of bar `owner`. */
export function setDock(owner: string, at: DockPoint | null): void {
  const was = docks.get(owner);
  if (at === null) {
    if (!was) return;
    docks.delete(owner);
  } else {
    if (was && was.left === at.left && was.top === at.top) return;
    // Re-inserted, so the bar that moved last is the newest.
    docks.delete(owner);
    docks.set(owner, at);
  }
  changed();
}

/** The slot the button docks into, or `null`: no tab bar on screen, so it floats. */
export function useDock(): DockPoint | null {
  const key = useSyncExternalStore(subscribe, newestKey, () => null);
  return useMemo(() => {
    if (key === null) return null;
    const [left, top] = key.split(",").map(Number);
    return { left: left!, top: top! };
  }, [key]);
}
