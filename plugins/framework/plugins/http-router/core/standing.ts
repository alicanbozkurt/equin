/**
 * The response header that tells the gateway a response is STANDING: a stream
 * that never ends on its own, which its client holds open to be told things
 * and reopens when it ends (an MCP `subscriptions/listen` stream, a peer's
 * signal stream). The gateway strips it before the client sees the response.
 *
 * A hot restart waits for the old backend's in-flight requests (up to 30 s) so
 * each finishes where it started. A standing response never finishes, so the
 * gateway treats it as it treats a WebSocket: not waited on, cut when the
 * backend is swapped out or handed over — the client reconnects to the
 * backend now serving (gateway/standing.go). Unmarked, one held every main
 * switch's old backend the full 30 s (report-1795631244-jxa565).
 *
 * Mark only a response that has no end of its own: a bounded stream (a tool
 * call's answer, a mutation's progress) left unmarked is waited for, which is
 * what keeps its work from being cut mid-way.
 *
 * Pinned to the gateway's `standingHeader` by `http-router:gateway-in-sync`.
 */
export const STANDING_RESPONSE_HEADER = "X-Equin-Standing";

/** `res`, marked standing (see STANDING_RESPONSE_HEADER). */
export function standingResponse(res: Response): Response {
  const headers = new Headers(res.headers);
  headers.set(STANDING_RESPONSE_HEADER, "1");
  return new Response(res.body, {
    status: res.status,
    statusText: res.statusText,
    headers,
  });
}
