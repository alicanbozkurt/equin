import { createContext, useContext, type ReactNode } from "react";

const ActionRowMarkContext = createContext<ReactNode>(null);

/**
 * A mark every action row inside `children` draws after its label (the
 * `"row"` rung, `PanelActionRow`) — for a HOST listing actions it did not
 * write (a slot's contributions) that must say something about one of them —
 * that it is developer-only — on the row itself, without each contributor
 * remembering to. The row twin of the control panel's `LabelMark`. Renders no
 * box.
 */
export function ActionRowMark({
  mark,
  children,
}: {
  mark: ReactNode;
  children: ReactNode;
}) {
  return <ActionRowMarkContext value={mark}>{children}</ActionRowMarkContext>;
}

/** The mark the nearest {@link ActionRowMark} asks rows to draw. */
export function useActionRowMark(): ReactNode {
  return useContext(ActionRowMarkContext);
}
