import { cn } from "@plugins/primitives/plugins/css/plugins/ui-kit/web";
import type { ReactElement } from "react";
import { useMultiSelectItem } from "./use-multi-select-item";
import { useSelectionBoxShown } from "./touch-selection";

export type SelectionCheckboxProps = {
  id: string;
  className?: string;
};

export function SelectionCheckbox({
  id,
  className,
}: SelectionCheckboxProps): ReactElement | null {
  const { isSelected, isActive, toggle } = useMultiSelectItem(id);
  const shown = useSelectionBoxShown();
  // On touch the box is drawn only in selection mode (a long-press enters
  // it): nothing hovers there to reveal it at rest.
  if (!shown) return null;

  return (
    <input
      type="checkbox"
      checked={isSelected}
      onChange={() => {}}
      onClick={toggle}
      aria-label="Select item"
      // eslint-disable-next-line layout/no-adhoc-layout -- rigid leaf: a bare native checkbox that must not shrink inside its consumer-owned flex row (no primitive wraps a native <input>)
      className={cn(
        "size-3.5 shrink-0 accent-primary",
        // The mouse path. On touch the box is not drawn until selection
        // mode is on (above), when it is not hidden.
        !isActive &&
          "opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto",
        className,
      )}
    />
  );
}
