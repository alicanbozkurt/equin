import { useEffect, type RefObject } from "react";
import { findScrollParent } from "@plugins/primitives/plugins/dom/plugins/auto-scroll/web";
import { useEventCallback } from "@plugins/primitives/plugins/latest-ref/web";

/** The attribute an open-or-closed fold group's box (its row and members)
 *  carries, valued by its expand key: a click inside it is no click away. */
export const FOLD_GROUP_ATTR = "data-fold-group";

// A click landing in one of these hit a control, not empty space.
const CONTROL =
  "button, a[href], input, textarea, select, label, [role='button'], [role='menuitem'], [role='tab'], [contenteditable='true']";

/**
 * A click away from an open fold row closes it: on another row of the list
 * (another message), or on empty space of the list's scroller (between, under
 * or beside the rows) — anywhere but inside the open group itself. A control
 * outside the list (the toolbar's search, Filter) and everything outside the
 * scroller (a reader pane beside it, a menu's portal) leave it open.
 *
 * Listened in the capture phase so a row's own handler stopping the event
 * (an action cluster) is still seen; mounted only while a fold row is open.
 */
export function useFoldDismiss({
  root,
  openKeys,
  close,
}: {
  root: RefObject<HTMLElement | null>;
  /** The expand keys of the fold rows drawn open. */
  openKeys: readonly string[];
  /** Closes the given fold rows (one expand-map write). */
  close: (keys: readonly string[]) => void;
}): void {
  const onClick = useEventCallback((event: MouseEvent) => {
    const list = root.current;
    const target = event.target;
    if (!list || !(target instanceof Element)) return;
    // A press on a fold row is its own toggle's (opening one closes the
    // others already).
    if (list.contains(target) && target.closest("[data-fold-row]")) return;
    const inGroup = target
      .closest(`[${FOLD_GROUP_ATTR}]`)
      ?.getAttribute(FOLD_GROUP_ATTR);
    const away = list.contains(target)
      ? true
      : findScrollParent(list).contains(target) &&
        target.closest(CONTROL) === null;
    if (!away) return;
    const keys = openKeys.filter((k) => k !== inGroup);
    if (keys.length > 0) close(keys);
  });
  const anyOpen = openKeys.length > 0;
  useEffect(() => {
    if (!anyOpen) return;
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [anyOpen, onClick]);
}
