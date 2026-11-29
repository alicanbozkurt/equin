import type { ViewState } from "./types";

/**
 * What a view's rows are a window of, as one string: its filter, sort,
 * search, grouping and filter scope. A layout hands it to its renderer's
 * `useRowFold` (`query`): while it holds, a row that leaves the list (a thread
 * archived, a task deleted) folds out; a change of it (a filter narrowing the
 * list) lands as it is.
 */
export function rowsQueryOf(state: ViewState): string {
  return JSON.stringify([
    state.filter,
    state.sort,
    state.query,
    state.groupBy ?? null,
    state.filterScope ?? null,
  ]);
}
