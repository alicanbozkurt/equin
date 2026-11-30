import { useContext, type CSSProperties, type ReactNode } from "react";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { SortableKeyboardContext } from "./sortable-list";

export interface SortableItemState {
  isDragging: boolean;
  /**
   * Spread onto the drag handle when `handle` is set. Carries the activator
   * `ref` too, so keyboard focus returns to the handle after a keyboard drag.
   */
  handleProps?: Record<string, unknown>;
}

export interface SortableItemProps {
  id: string;
  /**
   * The item drags by a handle (`handleProps`), which wears dnd-kit's a11y
   * attributes and is the keyboard activator. Without it the whole item is a
   * POINTER-only drag source: its wrapper takes the pointer listeners and
   * nothing else — no `role="button"`, no `tabIndex` — so the item's own
   * control (a row's link or button) stays its one tab stop and is never
   * nested inside a fake button.
   */
  handle?: boolean;
  disabled?: boolean;
  className?: string | ((state: SortableItemState) => string);
  /** Extra attributes for the moving wrapper box (e.g. `data-*` test hooks). */
  wrapperProps?: Record<`data-${string}`, string | number>;
  children: (state: SortableItemState) => ReactNode;
}

export function SortableItem({
  id,
  handle,
  disabled,
  className,
  wrapperProps: extraWrapperProps,
  children,
}: SortableItemProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id, disabled });
  const keyboard = useContext(SortableKeyboardContext);
  if (keyboard && !handle) {
    // No flaw: a keyboard drag needs a focusable activator of its own. The
    // wrapper would have to be a focusable role="button" around the item's
    // own control (nested interactive content, two tab stops), or catch the
    // Space/Enter bubbling up from that control. A handle is the activator.
    throw new Error(
      `SortableItem "${id}": a keyboard SortableList needs a handle on every item (handle + handleProps) — the whole item cannot be a keyboard activator`,
    );
  }

  const style: CSSProperties = {
    // Translate, NEVER `CSS.Transform`: without a DragOverlay, dnd-kit scales the
    // dragged item's transform to the rect it is over (over / active size), so
    // `CSS.Transform` squashes a tall item onto a short neighbour's aspect ratio.
    // Items here have arbitrary sizes; they must only ever move. The
    // `sortable-list/no-scaling-transform` lint rule keeps this true repo-wide.
    transform: CSS.Translate.toString(transform),
    transition,
  };

  // Whole-item drag: the pointer listeners alone. dnd-kit's `attributes`
  // (role="button", tabIndex=0, aria-roledescription="sortable") would make
  // the wrapper a focusable fake button around the item's own control.
  const wrapperProps = handle || !listeners ? {} : { ...listeners };

  const state: SortableItemState = {
    isDragging,
    ...(handle
      ? {
          handleProps: {
            ...attributes,
            ...listeners,
            ref: setActivatorNodeRef,
          },
        }
      : {}),
  };

  const resolvedClassName =
    typeof className === "function" ? className(state) : className;

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={resolvedClassName}
      {...extraWrapperProps}
      {...wrapperProps}
    >
      {children(state)}
    </div>
  );
}
