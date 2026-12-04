import { useMemo } from "react";
import type {
  LiveCollection,
  LiveOrderBy,
  LiveWhere,
} from "@plugins/network/plugins/live/core";
import {
  useLive,
  type LiveListResult,
} from "@plugins/network/plugins/live/web";
import type { DataViewFoldMembersSource } from "../../core";

/** The view's columns, as an open vocabulary (its codec checks the query). */
type OpenColumns = Record<string, { domain: "text" }>;

/**
 * An open headed fold row's own read (`FoldByHeadRule`): the value's rows,
 * the view's where ∧ `by = value` in the view's order, a window that grows
 * by a page (`loadMore`) — never the rows the list happened to load. Mount
 * it only while the fold row is open (a window read has no skip).
 */
export function useFoldMembersRead<TRow>(
  source: DataViewFoldMembersSource,
  value: string,
): LiveListResult<TRow> {
  const query = useMemo(() => {
    const q = source.query(value);
    // The view's own lowered filter and order, over its open vocabulary
    // (as the facet reads type theirs).
    return {
      where: q.where as LiveWhere<OpenColumns>,
      ...(q.orderBy !== undefined
        ? { orderBy: q.orderBy as LiveOrderBy<string> }
        : {}),
      ...(q.columns !== undefined ? { columns: q.columns } : {}),
    };
  }, [source, value]);
  // The view's collection, erased in the view (as its row and section reads
  // erase it).
  const collection = source.collection as unknown as LiveCollection<
    TRow,
    OpenColumns,
    string
  >;
  return useLive(collection, query);
}
