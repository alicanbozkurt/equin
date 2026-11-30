package main

import (
	"html"
	"net/http"
	"strings"
	"time"
)

// The held page: what a page load of a held worktree gets instead of the app's
// shell. A held backend (Worktree.StopHeld — a data reset, a Postgres major
// upgrade) cannot serve the app the shell would load, so the shell used to
// boot into requests answered 502 with nothing on screen saying why. The page
// shows the hold's reason ("Migrating PostgreSQL 18 → 19") and reloads itself
// the moment the hold ends: its script asks the same URL with
// awaitReleaseHeader, which the gateway answers when the hold is released
// (the hold's released channel, closed by Worktree.setPhase) — a long wait on
// the change itself, not a poll of the state.
//
// Served on the app's own host and path (never /gateway/*), so a deployed
// site's visitors get it too. 503 with Retry-After and no-store: a crawler
// reads "come back", and no cache keeps the page past the hold.

// awaitReleaseHeader marks the held page's wait request.
const awaitReleaseHeader = "X-Equin-Await-Release"

// awaitReleaseBudget bounds one wait: an answer before any front proxy's idle
// timeout gives up on a silent request (Caddy, a browser), after which the
// page asks again.
const awaitReleaseBudget = 50 * time.Second

// heldPageDefaultReason is shown for a hold whose holder gave no reason.
const heldPageDefaultReason = "This app is paused while its data is replaced"

// awaitRelease answers the held page's wait: 200 once the worktree is not
// held (at once when it already is not), 204 when it is still held after
// awaitReleaseBudget — the page then asks again.
func awaitRelease(w http.ResponseWriter, r *http.Request, wt *Worktree) {
	w.Header().Set("Cache-Control", "no-store")
	_, released, held := wt.HoldOf()
	if held {
		t := time.NewTimer(awaitReleaseBudget)
		defer t.Stop()
		select {
		case <-released:
		case <-t.C:
			w.WriteHeader(http.StatusNoContent)
			return
		case <-r.Context().Done():
			return
		}
	}
	w.WriteHeader(http.StatusOK)
}

// serveHeldPage writes the held page for a hold with this reason.
func serveHeldPage(w http.ResponseWriter, reason string) {
	if reason == "" {
		reason = heldPageDefaultReason
	}
	h := w.Header()
	h.Set("Content-Type", "text/html; charset=utf-8")
	h.Set("Cache-Control", "no-store")
	h.Set("Retry-After", "30")
	w.WriteHeader(http.StatusServiceUnavailable)
	_, _ = w.Write([]byte(heldPageHTML(reason)))
}

func heldPageHTML(reason string) string {
	r := html.EscapeString(reason)
	return strings.NewReplacer("{{reason}}", r, "{{header}}", awaitReleaseHeader).Replace(heldPageTemplate)
}

// The script asks the page's own URL with the wait header: 200 → the hold is
// over, reload into the app; 204 → still held, ask again. Anything else — no
// answer at all (the gateway itself restarting), or a front proxy's 502/504 —
// is asked again after 2 s: a bound around a peer that is gone, not a poll of
// the hold, and never a reload onto an edge's error page.
const heldPageTemplate = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<title>{{reason}} — equin</title>
<style>
  html, body { height: 100%; margin: 0; }
  body {
    display: flex; align-items: center; justify-content: center;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif;
    background: #f7f7f8; color: #1d1d20;
  }
  main { max-width: 32rem; padding: 2rem; text-align: center; }
  h1 { font-size: 1.25rem; font-weight: 600; margin: 0 0 .5rem; }
  p { margin: 0; color: #6b6b73; line-height: 1.5; }
  .dot {
    width: .625rem; height: .625rem; border-radius: 50%; margin: 0 auto 1.25rem;
    background: #6b7cff; animation: pulse 1.6s ease-in-out infinite;
  }
  @keyframes pulse { 50% { opacity: .3; } }
  @media (prefers-color-scheme: dark) {
    body { background: #151517; color: #ececf0; }
    p { color: #9a9aa3; }
  }
</style>
</head>
<body>
<main>
  <div class="dot" aria-hidden="true"></div>
  <h1>{{reason}}</h1>
  <p>equin will be back shortly. This page reloads by itself.</p>
</main>
<script>
(async () => {
  for (;;) {
    let res;
    try {
      res = await fetch(location.href, { headers: { "{{header}}": "1" }, cache: "no-store" });
    } catch {
      res = null;
    }
    if (res && res.status === 200) { location.reload(); return; }
    if (!res || res.status !== 204) await new Promise((r) => setTimeout(r, 2000));
  }
})();
</script>
</body>
</html>
`
