import type { CSSProperties, ReactNode } from "react";
import { VIEWPORT_INSETS_CLASS } from "../../core";

/** Keeps the room the home bar needs while the keyboard is down. */
const IN_FLOW: CSSProperties = { paddingBottom: "var(--dock-bottom)" };
/** Sits on the keyboard's top edge (the screen's bottom while it is down). */
const FLOATING: CSSProperties = {
  bottom: "var(--keyboard-inset)",
  paddingBottom: "var(--dock-bottom)",
};

export interface KeyboardDockProps {
  children: ReactNode;
  /**
   * `flow` (default): the last block of a column that fills the app frame —
   * a composer under a transcript. The frame already ends at the keyboard,
   * so the dock only keeps clear of the home bar.
   *
   * `float`: a bar that is not in any column's flow — a format toolbar over a
   * document. Fixed across the bottom of the viewport, on the keyboard's top
   * edge. Its own background reaches down over the home bar.
   */
  placement?: "flow" | "float";
  className?: string;
}

/**
 * A bar docked just above the on-screen keyboard, and clear of the home bar
 * while the keyboard is down. The bar's own content and background are the
 * caller's; the dock only places it.
 */
export function KeyboardDock({
  children,
  placement = "flow",
  className,
}: KeyboardDockProps) {
  const float = placement === "float";
  return (
    <div
      data-keyboard-dock={placement}
      // Joined, not cn()-merged: ui-kit's sheets read this plugin's insets,
      // so it imports nothing from ui-kit (nor from `rigid`, which does) —
      // and `className` is an addition, never a replacement of these.
      // eslint-disable-next-line layout/no-adhoc-layout -- the dock IS the viewport-bottom positioning primitive: rigid (shrink-0), fixed across the bottom, lifted by --keyboard-inset
      className={[
        "shrink-0",
        VIEWPORT_INSETS_CLASS,
        float ? "fixed inset-x-0" : "",
        className ?? "",
      ]
        .filter(Boolean)
        .join(" ")}
      style={float ? FLOATING : IN_FLOW}
    >
      {children}
    </div>
  );
}
