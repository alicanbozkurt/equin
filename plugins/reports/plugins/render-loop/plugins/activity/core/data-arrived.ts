/**
 * Data arriving from outside this tab: a live read's new value from the
 * server (a frame pushed on a change, a sub-ack answering a page the reader
 * asked for, an HTTP read's body), or another tab's write to storage this page
 * reads (a draft typed there). What re-renders is the page showing what
 * arrived — an agent's reply streaming in at 20 frames a second, a transcript
 * loading a long turn page by page, the Wish draft repainting at another
 * tab's typing pace — while nobody touches this tab. To the detector's idle
 * gate (no input for IDLE_MS) that looks exactly like a loop, so the code that
 * hands arrived data to this page's readers marks it, and the detector counts
 * it as activity, the way it counts a key press. A render that goes on with no
 * input and nothing arriving is still a loop.
 *
 * Marked at the two delivery points, never by a surface: live-state's cache
 * write (`NotificationsClient`, every apply path — WS update, patch, keyed
 * delta, derived page, HTTP body) and the web-storage store's cross-tab
 * listener. Each marks only when a reader in this page holds the value and the
 * value it holds changed: an arrival nothing here reads, or an identical
 * frame, redraws nothing and silences nothing.
 *
 * What it costs: the mark is page-wide. While data keeps arriving for ANY
 * reader on the page (every < IDLE_MS), the idle gate stays open and no loop
 * anywhere on it is judged — a busy page is judged in its quiet spells. And a loop that feeds itself through the server
 * (a render that writes, whose change is pushed back) reads as data arriving.
 */
let lastAt = Number.NEGATIVE_INFINITY;

/** Data from the server or another tab was just handed to a reader in this page. */
export function markDataArrived(): void {
  lastAt = performance.now();
}

/** When data last arrived for this page's readers (`performance.now()` time; -Infinity if never). */
export function lastDataArrivedAt(): number {
  return lastAt;
}
