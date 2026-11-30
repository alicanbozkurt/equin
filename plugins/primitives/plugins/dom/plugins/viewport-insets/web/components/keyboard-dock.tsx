import type { CSSProperties, ReactNode } from "react";
import { cn } from "@plugins/primitives/plugins/css/plugins/ui-kit/web";
import { rigidClass } from "@plugins/primitives/plugins/css/plugins/rigid/web";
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
      // eslint-disable-next-line layout/no-adhoc-layout -- the dock IS the viewport-bottom positioning primitive: fixed across the bottom, lifted by --keyboard-inset
      className={cn(
        rigidClass(),
        VIEWPORT_INSETS_CLASS,
        float && "fixed inset-x-0",
        className,
      )}
      style={float ? FLOATING : IN_FLOW}
    >
      {children}
    </div>
  );
}
