import type { ReactElement, ReactNode } from "react";
import { useIsTouch } from "@plugins/primitives/plugins/dom/plugins/input-mode/web";
import { MultiSelectProvider } from "./multi-select-provider";
import { SelectionBar } from "./selection-bar";

export type MultiSelectWithBarProps = {
  /** `MultiSelectProvider`'s `keep`. */
  keep: string | null;
  orderedIds: readonly string[];
  /** The bulk actions, in the bar. */
  actions?: ReactNode;
  /** Where the bar floats off touch (`SelectionBar`'s `placement`); on touch
   *  it is always `"bottom"`, under the thumb. */
  bar?: "top" | "bottom";
  children: ReactNode;
};

/**
 * A list's multi-select: the provider over its rows and the selection bar
 * placed where it belongs — before the rows (`top`) or after them (`bottom`,
 * a bottom sticky sticks within the box it ends). On touch the bar is the
 * bottom pill whatever the list asked: a phone's selection mode is entered by
 * a long-press, and its actions sit where the thumb is.
 */
export function MultiSelectWithBar({
  keep,
  orderedIds,
  actions,
  bar = "top",
  children,
}: MultiSelectWithBarProps): ReactElement {
  const touch = useIsTouch();
  const bottom = touch || bar === "bottom";
  return (
    <MultiSelectProvider keep={keep} orderedIds={orderedIds}>
      {bottom ? null : <SelectionBar actions={actions} />}
      {children}
      {bottom ? <SelectionBar actions={actions} placement="bottom" /> : null}
    </MultiSelectProvider>
  );
}
