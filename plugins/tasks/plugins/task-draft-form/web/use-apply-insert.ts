import { useEffect, useRef } from "react";
import type { TaskDraftInsert } from "./insert-request";

/**
 * Apply each insertion request to a draft once. Keyed on the request id (not
 * the text), so requesting the same snippet twice inserts twice, and a
 * re-render never re-applies one already taken. A seed applies only while the
 * draft is empty: it is a suggested start, never an addition to what the user
 * already wrote.
 *
 * The applied id lives as long as the calling component. A host whose draft
 * unmounts while the request is still pending (a sheet's content) passes
 * `onTaken`, told the id once the request is applied or skipped, to drop it
 * where it lives — or a remount would apply it again.
 */
export function useApplyInsert(
  insert: TaskDraftInsert | undefined,
  draftEmpty: boolean,
  apply: (snippet: string) => void,
  onTaken?: (id: number) => void,
): void {
  const appliedIdRef = useRef<number | null>(null);
  useEffect(() => {
    if (!insert || appliedIdRef.current === insert.id) return;
    appliedIdRef.current = insert.id;
    if (insert.mode !== "seed" || draftEmpty) apply(insert.text);
    onTaken?.(insert.id);
  }, [insert, draftEmpty, apply, onTaken]);
}
