/**
 * A reader asking a list for more of its rows: a paged read's `loadMore()`,
 * called when the reader scrolls to a list's edge or jumps to a row not loaded
 * yet. What lands is the page answering the reader — rows mounting, everything
 * that numbers or measures them re-rendering — and a chain of pages can keep
 * landing for seconds after the last scroll (a transcript loading a long turn
 * back to its prompt, 2–4 pages/s). That is the page doing what it was asked
 * to, not a loop — but to the detector's idle gate (no input for IDLE_MS) it
 * looks exactly like one. So the paged read marks it when a page is asked for,
 * and the detector counts it as activity, the way it counts a key press.
 *
 * Marked by the live paged reads themselves (network/live), so every list that
 * grows by `loadMore()` is covered without its owner knowing about it. A chain
 * ends when the list cannot grow, so a mark never outlives the rows it brought.
 */
let lastAt = Number.NEGATIVE_INFINITY;

/** A list was just asked for more rows (a paged read's `loadMore()`). */
export function markLoadMore(): void {
  lastAt = performance.now();
}

/** When more rows were last asked for (`performance.now()` time; -Infinity if never). */
export function lastLoadMoreAt(): number {
  return lastAt;
}
