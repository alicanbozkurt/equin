package main

import (
	"encoding/json"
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

// --- Open tabs: the hold watch and held traffic ---
//
// A tab that already runs the app never loads the held page: its socket and
// requests just stop reaching a backend. Two answers let it say why:
//
//   - held traffic: every /api and /ws request to a held worktree is answered
//     503 with heldHeader (and Retry-After, no-store) instead of a bare 502,
//     so a page's own probe (the health client's reachHost) can tell "held on
//     purpose" from "down" — and file no wedge for it. A WebSocket upgrade
//     gets the same answer, though a browser never shows it to the page.
//   - the hold watch: a request on the app's own host and path carrying
//     holdWatchHeader: `free` or `held`, the state the tab believes. The
//     gateway answers JSON {"held", "reason"?} the moment the hold differs
//     from it — at once when it already does — or 204 after
//     awaitReleaseBudget (ask again); every answer echoes holdWatchHeader,
//     which an older gateway's does not. A `free` watch waits on the worktree's
//     holdBegan (Worktree.setPhase), a `held` one on the hold's release: a
//     long wait on the change itself, not a poll. A tab watches only while
//     its live socket is down (infra/health/backend-held), so a hold that
//     begins mid-stop (the socket closes before the hold is set) is still
//     answered: the watch waits for it.
//
// Both on the app's own host (never /gateway/*), so a deployed site's
// visitors get them too. Header names are pinned to the web half's by the
// backend-held:gateway-in-sync check.

// holdWatchHeader marks a hold watch; its value is the state the asker
// believes: holdWatchFree or holdWatchHeld.
const holdWatchHeader = "X-Equin-Hold-Watch"

const (
	holdWatchFree = "free"
	holdWatchHeld = "held"
)

// heldHeader marks an /api or /ws answer as the hold's (value "1").
const heldHeader = "X-Equin-Held"

// holdWatchAnswer is a hold watch's 200 body. Reason is the hold's (the
// default one when the holder gave none); absent when not held.
type holdWatchAnswer struct {
	Held   bool   `json:"held"`
	Reason string `json:"reason,omitempty"`
}

// watchHold answers a hold watch (see above). A value other than free / held
// is a 400 naming the two.
func watchHold(w http.ResponseWriter, r *http.Request, wt *Worktree) {
	// Every answer echoes the header: what tells a tab this gateway speaks
	// the watch (an older one answers the same request with the SPA shell or
	// the held page).
	w.Header().Set(holdWatchHeader, "1")
	w.Header().Set("Cache-Control", "no-store")
	var believesHeld bool
	switch v := r.Header.Get(holdWatchHeader); v {
	case holdWatchFree:
	case holdWatchHeld:
		believesHeld = true
	default:
		http.Error(w, holdWatchHeader+" must be "+holdWatchFree+" or "+holdWatchHeld+", got "+v, http.StatusBadRequest)
		return
	}
	t := time.NewTimer(awaitReleaseBudget)
	defer t.Stop()
	for {
		now := wt.holdChangeOf()
		if now.held != believesHeld {
			ans := holdWatchAnswer{Held: now.held}
			if now.held {
				ans.Reason = now.reason
				if ans.Reason == "" {
					ans.Reason = heldPageDefaultReason
				}
			}
			w.Header().Set("Content-Type", "application/json")
			_ = json.NewEncoder(w).Encode(ans)
			return
		}
		select {
		case <-now.changed:
			// Re-read: a release followed by a new hold, or a hold that
			// began and ended, is judged on the state now.
		case <-t.C:
			w.WriteHeader(http.StatusNoContent)
			return
		case <-r.Context().Done():
			return
		}
	}
}

// serveHeldTraffic answers an /api or /ws request to a held worktree: 503,
// heldHeader, the hold's error (its reason and how it ends) as text.
func serveHeldTraffic(w http.ResponseWriter, err error) {
	h := w.Header()
	h.Set(heldHeader, "1")
	h.Set("Cache-Control", "no-store")
	h.Set("Retry-After", "30")
	http.Error(w, err.Error(), http.StatusServiceUnavailable)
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
