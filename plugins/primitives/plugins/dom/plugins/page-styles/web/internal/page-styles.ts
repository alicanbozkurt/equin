import { useSyncExternalStore } from "react";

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
let observer: MutationObserver | null = null;

/**
 * Called once when the stylesheet applies. One observer on `<html>`'s class
 * for every subscriber, released with the last one (and once the class is
 * gone: it never comes back).
 */
function subscribe(listener: () => void): () => void {
  if (pageStylesApplied()) return () => {};
  listeners.add(listener);
  if (observer === null) {
    observer = new MutationObserver(() => {
      if (!pageStylesApplied()) return;
      observer?.disconnect();
      observer = null;
      const due = [...listeners];
      listeners.clear();
      for (const l of due) l();
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class"],
    });
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      observer?.disconnect();
      observer = null;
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
