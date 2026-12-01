import { useContext, type MouseEvent } from "react";
import { useIsTouch } from "@plugins/primitives/plugins/dom/plugins/input-mode/web";
import {
  holdOwnerProps,
  type HoldOwnerProps,
} from "@plugins/primitives/plugins/dom/plugins/gestures/web";
import {
  MultiSelectContext,
  useMultiSelectContext,
} from "./multi-select-context";

/** The handlers an item's own element wears for {@link useTouchSelection}. */
export type TouchSelectionProps = HoldOwnerProps & {
  onContextMenu?: (e: MouseEvent) => void;
  onClickCapture?: (e: MouseEvent) => void;
};

/** Whether a contextmenu came from a finger: the gestures primitive turns a
 *  held touch into a contextmenu `PointerEvent` whose `pointerType` is
 *  `touch`; a mouse's right-click is left to the item's own menu. */
function isTouchPress(e: MouseEvent): boolean {
  const native = e.nativeEvent;
  return (
    typeof PointerEvent !== "undefined" &&
    native instanceof PointerEvent &&
    native.pointerType === "touch"
  );
}

/**
 * Selection mode on touch, for one item of a `MultiSelectProvider`: there is
 * no hover to reveal a checkbox, so a finger enters the selection by holding
 * an item (a long-press — gestures' contextmenu), and while anything is
 * selected a tap toggles the item it lands on instead of opening it. Clearing
 * the selection (the bar's ✕, Escape) leaves the mode.
 *
 * Spread the result on the item's own element — the whole row, so the press
 * and the tap land anywhere on it. Off touch it is `{}`: a mouse selects
 * through the hover-revealed box.
 *
 * A long-press another handler inside the item already claimed (a cell's own
 * context menu, `preventDefault`) is left to it.
 *
 * **The hold is the selection's at rest, the drag's in selection mode.** Out
 * of selection mode the item owns its hold (gestures' `holdOwnerProps`), so a
 * draggable item (manual order, a tree's reorder) does not start its 250ms
 * touch drag under the 450ms long-press. In selection mode a tap selects, the
 * hold is free, and the same hold picks the item up to reorder it.
 *
 * `id: null` — the item is not selectable (a list drawn without a selection):
 * `{}`, and no provider is needed. Otherwise one must be above.
 */
export function useTouchSelection(id: string | null): TouchSelectionProps {
  const touch = useIsTouch();
  const ctx = useContext(MultiSelectContext);
  if (id === null) return {};
  if (ctx === null)
    throw new Error(
      "useTouchSelection(id) must be used inside <MultiSelectProvider>",
    );
  if (!touch) return {};
  const { state, dispatch } = ctx;
  const active = state.isActive;
  const selected = state.selectedIds.has(id);
  return {
    ...holdOwnerProps(!active),
    onContextMenu: (e) => {
      if (e.defaultPrevented || !isTouchPress(e)) return;
      // Claimed: the gestures primitive then eats the release's click.
      e.preventDefault();
      e.stopPropagation();
      if (!selected) dispatch({ type: "TOGGLE", id, shiftKey: false });
    },
    onClickCapture: active
      ? (e) => {
          e.preventDefault();
          e.stopPropagation();
          dispatch({ type: "TOGGLE", id, shiftKey: false });
        }
      : undefined,
  };
}

/**
 * Whether an item's selection box is drawn: always off touch (revealed by
 * hover there), and on touch only while selection mode is on — at rest a
 * finger has no hover to reveal it, and a box over every row's icon would
 * crowd a phone row. Selection mode is entered by a long-press
 * ({@link useTouchSelection}).
 */
export function useSelectionBoxShown(): boolean {
  const touch = useIsTouch();
  const { state } = useMultiSelectContext();
  return !touch || state.isActive;
}
