import { createContext } from "react";
import type { Gesture } from "@plugins/primitives/plugins/link-gesture/core";

/**
 * Provided by the layout renderer (e.g. Miller columns) to let PaneChrome
 * hook into layout-level interactions without a hard dependency from the
 * pane primitive back to the layout plugin.
 */
export const PaneLayoutContext = createContext<{
  onDoubleClickHeader: () => void;
  dragHandleProps?: Record<string, unknown>;
  /** This column is at the surface's start (leftmost) edge. */
  atSurfaceStart?: boolean;
  /** This column is at the surface's end (rightmost) edge. */
  atSurfaceEnd?: boolean;
  /**
   * The renderer paints this pane ALONE: its ancestors in the route are not on
   * screen (full-pane). Closing it then reads as going back to the parent, so
   * the chrome draws a leading Back button in place of the trailing ×, and
   * drops the same-app "Expand pane" — there is nothing beside it to detach
   * from.
   */
  ancestorsHidden?: boolean;
  /**
   * Stack navigation (a phone): one pane at a time, the way out of a child is
   * Back. Back then names where it goes ("‹ Tasks") and takes the place of the
   * surface's leading control (the sidebar toggle) — a pane deeper than the
   * stack's root leads with Back alone.
   */
  stack?: boolean;
  /**
   * The layout's own Back gesture (a stack's edge swipe) runs the Back this
   * pane's header shows, so the two never disagree: the header publishes it
   * here while mounted (`null`: no Back).
   */
  publishBack?: (back: ((gesture: Gesture) => void) | null) => void;
} | null>(null);
