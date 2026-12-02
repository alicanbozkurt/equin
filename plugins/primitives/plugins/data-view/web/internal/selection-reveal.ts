import { useCallback, useState } from "react";

/**
 * The selection's say over a view's disclosures (a fold row, a row's attached
 * rows): a disclosure holding the selected row is drawn open, so the row the
 * user has open is on screen — UNLESS the user collapsed that very disclosure
 * while this same row was selected. An explicit collapse always wins; the
 * selection opens it again only once it moves to another row (j / k, a link,
 * a click elsewhere), never by staying where it is.
 *
 * `dismissed` is in memory, per view instance: a choice made for one
 * selection, not a durable one (the expand map holds that).
 */
export interface SelectionReveal {
  /** The selected row's key; `undefined` = nothing selected. */
  readonly selectedRowId: string | undefined;
  /** Whether the disclosure under `expandKey` was collapsed while the
   *  current selection held. */
  readonly dismissed: (expandKey: string) => boolean;
}

/** A reveal with nothing dismissed: the selection opens what holds it. */
export function selectionReveal(
  selectedRowId: string | undefined,
): SelectionReveal {
  return { selectedRowId, dismissed: () => false };
}

/**
 * The view's `SelectionReveal`, and `record` — handed every expand-map write
 * the view makes, so a collapse made while a row is selected holds for that
 * selection (and an expand forgets it). The collapses are forgotten as soon as
 * the selection moves: selecting a member again, even the same one after
 * another, reveals it.
 */
export function useSelectionReveal(selectedRowId: string | undefined): {
  reveal: SelectionReveal;
  record: (changes: readonly { id: string; expanded: boolean }[]) => void;
} {
  // The expand keys collapsed under the selection `under`.
  const [collapsed, setCollapsed] = useState<{
    under: string | undefined;
    keys: ReadonlySet<string>;
  }>(() => ({ under: selectedRowId, keys: new Set() }));
  // The selection moved: forget (adjusting state while rendering — React
  // re-renders at once, before anything is drawn).
  let current = collapsed;
  if (current.under !== selectedRowId) {
    current = { under: selectedRowId, keys: new Set() };
    setCollapsed(current);
  }
  const record = useCallback(
    (changes: readonly { id: string; expanded: boolean }[]) => {
      if (selectedRowId === undefined) return;
      setCollapsed((prev) => {
        const keys = new Set(prev.under === selectedRowId ? prev.keys : []);
        for (const c of changes) {
          if (c.expanded) keys.delete(c.id);
          else keys.add(c.id);
        }
        return { under: selectedRowId, keys };
      });
    },
    [selectedRowId],
  );
  const keys = current.keys;
  return {
    reveal: {
      selectedRowId,
      dismissed: (key) => selectedRowId !== undefined && keys.has(key),
    },
    record,
  };
}
