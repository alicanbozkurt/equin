import * as React from "react";
import { closeWhenHoldDrags } from "@plugins/primitives/plugins/dom/plugins/gestures/web";

/**
 * Closes a popup that opened for a draggable item's long-press once that hold
 * becomes a drag. A finger's hold on a draggable item (a Home app card, a
 * reorderable row) opens its menu the moment it picks the item up, the finger
 * still down (gestures); moving on from there drags it, and the menu gives
 * way — as an Android launcher's does. A popup opened any other way is not
 * held to it (`closeWhenHoldDrags` holds nothing then).
 *
 * Every ui-kit popup root calls it with its open state and the close it
 * already has, so a menu, popover, dialog or sheet a long-press opens needs
 * nothing of its own.
 */
export function useHoldDragDismiss(open: boolean, close: () => void): void {
  const closeRef = React.useRef(close);
  React.useLayoutEffect(() => {
    closeRef.current = close;
  });
  // A layout effect: subscribed in the commit that opened it, before the
  // finger's next move can turn the hold into a drag.
  React.useLayoutEffect(() => {
    if (!open) return;
    return closeWhenHoldDrags(() => closeRef.current());
  }, [open]);
}
