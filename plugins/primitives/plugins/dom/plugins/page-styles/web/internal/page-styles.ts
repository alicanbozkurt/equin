import { useSyncExternalStore } from "react";
import { watchMutations } from "@plugins/primitives/plugins/dom/plugins/after-layout/web";

import { STYLESHEET_PENDING_CLASS } from "../../core";

/**
 * Does the page's stylesheet apply yet? `false` only on a composed page whose
 * global stylesheet is still loading (a cold load, or a tab reloaded in the
 * background for an update): its content has no boxes and no rule applies,
 * so a computed style or a layout read now says nothing about the page.
 */
export function pageStylesApplied(): boolean {
  return !document.documentElement.classList.contains(STYLESHEET_PENDING_CLASS);
}

const listeners = new Set<() => void>();
let stopWatch: (() => void) | null = null;

/**
 * Called once when the stylesheet applies, in the after-layout phase of the
 * frame that first lays the page out (so a listener reading layout reads it
 * free). One watch on `<html>`'s class for every subscriber, released with the
 * last one (and once the class is gone: it never comes back).
 */
function subscribe(listener: () => void): () => void {
  if (pageStylesApplied()) return () => {};
  listeners.add(listener);
  stopWatch ??= watchMutations(
    document.documentElement,
    { attributes: true, attributeFilter: ["class"] },
    () => {
      if (!pageStylesApplied()) return;
      stopWatch?.();
      stopWatch = null;
      const due = [...listeners];
      listeners.clear();
      for (const l of due) l();
    },
  );
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      stopWatch?.();
      stopWatch = null;
    }
  };
}

/**
 * Run `fn` once the page's stylesheet applies: now if it already does, else
 * when the reveal script drops the pending class. Returns a cancel.
 */
export function whenPageStylesApplied(fn: () => void): () => void {
  if (pageStylesApplied()) {
    fn();
    return () => {};
  }
  return subscribe(fn);
}

/**
 * {@link pageStylesApplied}, live: re-renders once when the stylesheet
 * applies. Put it in the deps of an effect that reads computed styles or
 * layout at mount, and return early while it is `false`.
 */
export function usePageStylesApplied(): boolean {
  return useSyncExternalStore(subscribe, pageStylesApplied, () => true);
}
