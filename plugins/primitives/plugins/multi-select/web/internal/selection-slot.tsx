import {
  createContext,
  useContext,
  useState,
  type ReactElement,
  type ReactNode,
} from "react";
import { RowActionsRelay } from "@plugins/primitives/plugins/row-actions/web";
import { useIsTouch } from "@plugins/primitives/plugins/dom/plugins/input-mode/web";
import { useMultiSelectContext } from "./multi-select-context";

/** The selection bar's slot for the one selected item's own actions, and
 *  its setter (the bar's ref). One per provider. */
type SelectionSlot = readonly [
  HTMLElement | null,
  (el: HTMLElement | null) => void,
];

const SelectionSlotContext = createContext<SelectionSlot | null>(null);

/** Holds the bar's slot element for the provider's subtree. */
export function SelectionSlotProvider({
  children,
}: {
  children: ReactNode;
}): ReactElement {
  const slot = useState<HTMLElement | null>(null);
  return <SelectionSlotContext value={slot}>{children}</SelectionSlotContext>;
}

/** The bar's ref for its slot: where the selected item's actions draw. */
export function useSelectionSlotRef(): (el: HTMLElement | null) => void {
  const slot = useContext(SelectionSlotContext);
  if (slot === null)
    throw new Error("SelectionBar must be used inside <MultiSelectProvider>");
  return slot[1];
}

/**
 * An item's own actions, in the selection bar while it is the ONE item
 * selected on touch — Android's contextual action bar: hold a row, and the
 * bar shows what that row offers (its row-action clusters, "Edit <field>"
 * included), beside the bulk actions. Wrap the item's content (its
 * `RowActions` inside); off touch, with nothing or several selected, the
 * clusters stay where they are (a touch row's are opened by its long-press
 * while nothing is selected).
 */
export function SelectionActionsRelay({
  id,
  children,
}: {
  id: string;
  children: ReactNode;
}): ReactNode {
  const touch = useIsTouch();
  const { state } = useMultiSelectContext();
  const slot = useContext(SelectionSlotContext);
  const alone =
    touch && state.selectedIds.size === 1 && state.selectedIds.has(id);
  return (
    <RowActionsRelay target={alone ? (slot?.[0] ?? null) : null}>
      {children}
    </RowActionsRelay>
  );
}
