import type { ReactElement } from "react";
import { Button } from "@plugins/primitives/plugins/css/plugins/ui-kit/web";
import "./overflow-sheet.css";

/**
 * The trigger of a sheet panel (`overflowPanel={{ sheet }}`): a ☰ whose three
 * bars fold into a ✕ while the sheet is open, so the control that opened the
 * menu is the one that closes it, where the thumb already is.
 *
 * Drawn bars rather than two glyphs swapped: the morph IS the feedback that
 * the tap landed, and a glyph swap has no in-between to animate.
 */
export function MenuToggle({
  label,
  open,
  onToggle,
}: {
  label: string;
  open: boolean;
  onToggle: () => void;
}): ReactElement {
  return (
    <Button
      variant="ghost"
      aspect="icon"
      aria-label={open ? `Close ${label.toLowerCase()}` : label}
      aria-haspopup="dialog"
      aria-expanded={open}
      onClick={onToggle}
      className="adaptive-bar-menu-toggle"
    >
      <i aria-hidden />
      <i aria-hidden />
      <i aria-hidden />
    </Button>
  );
}
