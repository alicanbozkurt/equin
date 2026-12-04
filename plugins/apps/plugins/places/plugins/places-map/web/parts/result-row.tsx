import type { ReactNode } from "react";
import { Line } from "@plugins/primitives/plugins/css/plugins/line/web";
import { layerClasses } from "@plugins/primitives/plugins/css/plugins/layer/web";
import { cn } from "@plugins/primitives/plugins/css/plugins/ui-kit/web";

// Local part `ResultRow` (surface parts, kind "local-part").
//
// Why no shared part fits: a search hit or a pick is a row of several lines
// (a thumbnail beside a name, facts, a note, a Save button) whose fill is
// lit by a hover LINKED with its pin on the map, not only by the pointer on
// it, and which holds controls of its own. `Part.Row` is one line of text
// with a fill of its own; `Part.Option` is a bordered choice.

interface ResultRowProps {
  /** Lit: the pointer is on it, or on its pin. */
  highlighted: boolean;
  onHover: (over: boolean) => void;
  children: ReactNode;
}

/**
 * A result as a card-sized row. With `open`, the whole row opens the result
 * (a full-bleed button under its content, so the controls in it stay their
 * own).
 */
export function ResultRow({
  highlighted,
  onHover,
  open,
  placeId,
  children,
}: ResultRowProps & {
  open?: { label: string; onOpen: () => void };
  /** The Google place it stands for (read by scripts and the map's reveal). */
  placeId: string;
}): ReactNode {
  return (
    <div
      data-google-place-id={placeId}
      onMouseEnter={() => onHover(true)}
      onMouseLeave={() => onHover(false)}
      className={cn(
        "relative rounded-panel-row p-sm transition-colors",
        highlighted && "bg-hover-fill",
      )}
    >
      {open === undefined ? null : (
        <button
          type="button"
          aria-label={open.label}
          onClick={open.onOpen}
          className={cn(layerClasses(), "rounded-panel-row")}
        />
      )}
      {children}
    </div>
  );
}

/** A result as a line of a list (a transcript's picks): the dense form. */
export function ResultRowItem({
  highlighted,
  onHover,
  children,
}: ResultRowProps): ReactNode {
  return (
    <li
      onMouseEnter={() => onHover(true)}
      onMouseLeave={() => onHover(false)}
      className={cn(
        "rounded-md px-xs py-2xs transition-colors",
        highlighted && "bg-hover-fill",
      )}
    >
      {children}
    </li>
  );
}

/**
 * A result as the body of a list's row (the page overlay's DataView list,
 * which owns the row's box, fill and hover): the thumbnail and the lines
 * beside it, with a hair of air above and under the thumbnail so two rows'
 * pictures never touch.
 */
export function ResultRowBody({
  children,
}: {
  children: ReactNode;
}): ReactNode {
  return <Line className="gap-sm py-2xs">{children}</Line>;
}
