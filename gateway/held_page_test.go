package main

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func postStopHeldReason(p *Proxy, name, reason string) *httptest.ResponseRecorder {
	req := httptest.NewRequest(http.MethodPost, "http://localhost:9000/gateway/worktrees/"+name+"/stop?hold=1&reason="+reason, nil)
	rec := httptest.NewRecorder()
	p.ServeHTTP(rec, req)
	return rec
}

func getDocument(p *Proxy, url string) *httptest.ResponseRecorder {
	req := httptest.NewRequest(http.MethodGet, url, nil)
	req.Header.Set("Sec-Fetch-Dest", "document")
	req.Header.Set("Sec-Fetch-Mode", "navigate")
	req.Header.Set("Sec-Fetch-Site", "none")
	rec := httptest.NewRecorder()
	p.ServeHTTP(rec, req)
	return rec
}

// A hold's reason is in the worktree's status and in what traffic is answered.
func TestHoldReasonInStatusAndErrHeld(t *testing.T) {
	fx := newStaticProxy(t)
	rec := postStopHeldReason(fx.proxy, "alpha", "Migrating+PostgreSQL+18+%E2%86%92+19")
	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d %q", rec.Code, rec.Body.String())
	}
	st := decodeStatus(t, rec)
	if !st.Held || st.HeldReason != "Migrating PostgreSQL 18 → 19" || st.HeldSince == nil {
		t.Fatalf("status = %+v, want held with its reason and since", st)
	}
	_, err := fx.reg.Resolve("alpha").Ensure(context.Background(), StartBackground, "test")
	if !errors.Is(err, ErrHeld) || !strings.Contains(err.Error(), "Migrating PostgreSQL 18 → 19") {
		t.Fatalf("Ensure err = %v, want ErrHeld naming the reason", err)
	}
}

// A page load of a held worktree gets the held page — the reason, escaped —
// instead of the app's shell; a plain worktree gets the shell.
func TestHeldWorktreeServesHeldPage(t *testing.T) {
	fx := newStaticProxy(t)
	if rec := getDocument(fx.proxy, "http://alpha.localhost:9000/pages/x"); !strings.Contains(rec.Body.String(), "spa-shell") {
		t.Fatalf("not held: body %q, want the shell", rec.Body.String())
	}
	if err := fx.reg.Resolve("alpha").StopHeld(context.Background(), "Migrating <PostgreSQL> 18 → 19"); err != nil {
		t.Fatal(err)
	}
	rec := getDocument(fx.proxy, "http://alpha.localhost:9000/pages/x")
	body := rec.Body.String()
	if rec.Code != http.StatusServiceUnavailable || rec.Header().Get("Retry-After") == "" || rec.Header().Get("Cache-Control") != "no-store" {
		t.Fatalf("held page = %d %v", rec.Code, rec.Header())
	}
	if strings.Contains(body, "spa-shell") || !strings.Contains(body, "Migrating &lt;PostgreSQL&gt; 18 → 19") || strings.Contains(body, "<PostgreSQL>") {
		t.Fatalf("held page body %q, want the escaped reason and no shell", body)
	}
	if !strings.Contains(body, `fetch("`+awaitReleasePath+`"`) {
		t.Fatal("the held page must wait on its release, on its own path")
	}

	// No reason given: the page still says what is happening.
	fx2 := newStaticProxy(t)
	if err := fx2.reg.Resolve("alpha").StopHeld(context.Background(), ""); err != nil {
		t.Fatal(err)
	}
	if body := getDocument(fx2.proxy, "http://alpha.localhost:9000/").Body.String(); !strings.Contains(body, heldPageDefaultReason) {
		t.Fatalf("no-reason held page %q, want the default reason", body)
	}
}

func awaitReq(p *Proxy, ctx context.Context) *httptest.ResponseRecorder {
	req := httptest.NewRequest(http.MethodGet, "http://alpha.localhost:9000"+awaitReleasePath, nil).WithContext(ctx)
	rec := httptest.NewRecorder()
	p.ServeHTTP(rec, req)
	return rec
}

// The held page's wait answers the moment the hold ends — here a deploy start
// — and at once when the worktree is not held.
func TestAwaitReleaseAnswersWhenHoldEnds(t *testing.T) {
	fx := newStaticProxy(t)
	if rec := awaitReq(fx.proxy, context.Background()); rec.Code != http.StatusOK {
		t.Fatalf("not held: %d, want 200 at once", rec.Code)
	}
	wt := fx.reg.Resolve("alpha")
	if err := wt.StopHeld(context.Background(), "upgrade"); err != nil {
		t.Fatal(err)
	}

	got := make(chan int, 1)
	go func() { got <- awaitReq(fx.proxy, context.Background()).Code }()
	select {
	case c := <-got:
		t.Fatalf("answered %d while still held", c)
	case <-time.After(200 * time.Millisecond):
	}

	// Re-holding with a new reason is the same hold: the wait goes on.
	if err := wt.StopHeld(context.Background(), "still upgrading"); err != nil {
		t.Fatal(err)
	}
	if st := wt.Snapshot(); st.HeldReason != "still upgrading" {
		t.Fatalf("re-hold reason = %q", st.HeldReason)
	}
	select {
	case c := <-got:
		t.Fatalf("answered %d on a re-hold", c)
	case <-time.After(100 * time.Millisecond):
	}

	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	go func() { _, _ = wt.Ensure(ctx, StartDeploy, "test") }()
	select {
	case c := <-got:
		if c != http.StatusOK {
			t.Fatalf("after release: %d, want 200", c)
		}
	case <-time.After(5 * time.Second):
		t.Fatal("the wait did not answer once the hold ended")
	}
}

// A handover carries the hold's reason and since to the successor.
func TestHoldReasonSurvivesHandover(t *testing.T) {
	fx := newStaticProxy(t)
	wt := fx.reg.Resolve("alpha")
	if err := wt.StopHeld(context.Background(), "upgrade"); err != nil {
		t.Fatal(err)
	}
	since := *wt.Snapshot().HeldSince
	st := exportState(fx.reg, nil, nil)
	if len(st.Worktrees) != 1 || st.Worktrees[0].HeldReason != "upgrade" {
		t.Fatalf("exported %+v", st.Worktrees)
	}
	fx2 := newStaticProxy(t)
	wt2 := fx2.reg.Resolve("alpha")
	wt2.restoreIdleState(st.Worktrees[0])
	snap := wt2.Snapshot()
	if !snap.Held || snap.HeldReason != "upgrade" || !snap.HeldSince.Equal(since.Truncate(time.Millisecond)) {
		t.Fatalf("restored %+v, want held with reason and since", snap)
	}
}

// An /api or /ws request to a held worktree is the hold's answer — 503 with
// heldHeader and the reason — so an open tab can tell it from a backend that
// is down.
func TestHeldTrafficIsMarked(t *testing.T) {
	fx := newStaticProxy(t)
	if err := fx.reg.Resolve("alpha").StopHeld(context.Background(), "Migrating PostgreSQL 18 → 19"); err != nil {
		t.Fatal(err)
	}
	api := httptest.NewRequest(http.MethodGet, "http://alpha.localhost:9000/api/health", nil)
	ws := httptest.NewRequest(http.MethodGet, "http://alpha.localhost:9000/ws/notifications", nil)
	ws.Header.Set("Connection", "Upgrade")
	ws.Header.Set("Upgrade", "websocket")
	ws.Header.Set("Sec-WebSocket-Version", "13")
	ws.Header.Set("Sec-WebSocket-Key", "dGhlIHNhbXBsZSBub25jZQ==")
	for _, req := range []*http.Request{api, ws} {
		rec := httptest.NewRecorder()
		fx.proxy.ServeHTTP(rec, req)
		if rec.Code != http.StatusServiceUnavailable || rec.Header().Get(heldHeader) != "1" || rec.Header().Get("Cache-Control") != "no-store" {
			t.Fatalf("%s: %d %v, want 503 marked held", req.URL.Path, rec.Code, rec.Header())
		}
		if !strings.Contains(rec.Body.String(), "Migrating PostgreSQL 18 → 19") {
			t.Fatalf("%s: body %q, want the reason", req.URL.Path, rec.Body.String())
		}
	}
}

func watchReq(p *Proxy, believes string) *httptest.ResponseRecorder {
	req := httptest.NewRequest(http.MethodGet, "http://alpha.localhost:9000"+holdWatchPath+"?"+holdWatchBeliefParam+"="+believes, nil)
	rec := httptest.NewRecorder()
	p.ServeHTTP(rec, req)
	return rec
}

func decodeWatch(t *testing.T, rec *httptest.ResponseRecorder) holdWatchAnswer {
	t.Helper()
	if rec.Code != http.StatusOK || rec.Header().Get("Cache-Control") != "no-store" || rec.Header().Get(holdWatchHeader) != "1" {
		t.Fatalf("watch answered %d %v %q, want 200 no-store, marked", rec.Code, rec.Header(), rec.Body.String())
	}
	var ans holdWatchAnswer
	if err := json.Unmarshal(rec.Body.Bytes(), &ans); err != nil {
		t.Fatalf("watch body %q: %v", rec.Body.String(), err)
	}
	return ans
}

// A `free` watch answers the moment a hold begins — not before — with its
// reason; a `held` watch answers the moment it ends. A watch whose belief is
// already wrong answers at once.
func TestHoldWatchAnswersOnChange(t *testing.T) {
	fx := newStaticProxy(t)
	wt := fx.reg.Resolve("alpha")

	got := make(chan *httptest.ResponseRecorder, 1)
	go func() { got <- watchReq(fx.proxy, holdWatchFree) }()
	select {
	case rec := <-got:
		t.Fatalf("free watch answered %d while not held", rec.Code)
	case <-time.After(200 * time.Millisecond):
	}
	if err := wt.StopHeld(context.Background(), "Migrating PostgreSQL 18 → 19"); err != nil {
		t.Fatal(err)
	}
	select {
	case rec := <-got:
		if ans := decodeWatch(t, rec); !ans.Held || ans.Reason != "Migrating PostgreSQL 18 → 19" {
			t.Fatalf("free watch answered %+v, want held with the reason", ans)
		}
	case <-time.After(5 * time.Second):
		t.Fatal("the free watch did not answer once the hold began")
	}

	// Believing free while held: at once.
	if ans := decodeWatch(t, watchReq(fx.proxy, holdWatchFree)); !ans.Held {
		t.Fatalf("free watch while held = %+v", ans)
	}

	go func() { got <- watchReq(fx.proxy, holdWatchHeld) }()
	// A re-hold is the same hold: the held watch goes on.
	if err := wt.StopHeld(context.Background(), "still upgrading"); err != nil {
		t.Fatal(err)
	}
	select {
	case rec := <-got:
		t.Fatalf("held watch answered %d on a re-hold", rec.Code)
	case <-time.After(200 * time.Millisecond):
	}
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	go func() { _, _ = wt.Ensure(ctx, StartDeploy, "test") }()
	select {
	case rec := <-got:
		if ans := decodeWatch(t, rec); ans.Held || ans.Reason != "" {
			t.Fatalf("held watch answered %+v, want released", ans)
		}
	case <-time.After(5 * time.Second):
		t.Fatal("the held watch did not answer once the hold ended")
	}
}

// A hold with no reason is watched with the held page's default words; a
// watch naming no known state is refused.
func TestHoldWatchDefaultReasonAndBadValue(t *testing.T) {
	fx := newStaticProxy(t)
	if rec := watchReq(fx.proxy, "maybe"); rec.Code != http.StatusBadRequest {
		t.Fatalf("bad watch value: %d, want 400", rec.Code)
	}
	if err := fx.reg.Resolve("alpha").StopHeld(context.Background(), ""); err != nil {
		t.Fatal(err)
	}
	if ans := decodeWatch(t, watchReq(fx.proxy, holdWatchFree)); !ans.Held || ans.Reason != heldPageDefaultReason {
		t.Fatalf("no-reason hold watched as %+v", ans)
	}
}

// The hold routes are the gateway's own paths, answered no-store whatever the
// hold, never a backend's (a held one answers /api 503) — and a page's URL is
// never one of them, whatever headers it carries: a CDN keys by URL alone, so
// a header-distinguished answer on a page URL would be served the cached
// shell (and the shell cached for a hold request).
func TestHoldRoutesHaveTheirOwnPaths(t *testing.T) {
	fx := newStaticProxy(t)
	get := func(url string, hdr map[string]string) *httptest.ResponseRecorder {
		// Bounded: while held, the release wait answers only at the hold's
		// end or its 50 s budget — a cut wait writes its headers all the same.
		ctx, cancel := context.WithTimeout(context.Background(), 200*time.Millisecond)
		defer cancel()
		req := httptest.NewRequest(http.MethodGet, url, nil).WithContext(ctx)
		for k, v := range hdr {
			req.Header.Set(k, v)
		}
		rec := httptest.NewRecorder()
		fx.proxy.ServeHTTP(rec, req)
		return rec
	}
	for _, held := range []bool{false, true} {
		if held {
			if err := fx.reg.Resolve("alpha").StopHeld(context.Background(), "upgrade"); err != nil {
				t.Fatal(err)
			}
		}
		belief := holdWatchHeld
		if held {
			belief = holdWatchFree
		}
		for _, url := range []string{
			"http://alpha.localhost:9000" + awaitReleasePath,
			"http://alpha.localhost:9000" + holdWatchPath + "?" + holdWatchBeliefParam + "=" + belief,
			"http://alpha.localhost:9000" + heldPagePath,
			"http://alpha.localhost:9000" + holdRoutePrefix + "nope",
		} {
			rec := get(url, nil)
			if rec.Header().Get("Cache-Control") != "no-store" || rec.Header().Get(heldHeader) != "" {
				t.Fatalf("held=%v %s: %d %v, want the gateway's no-store answer", held, url, rec.Code, rec.Header())
			}
		}
	}
	// The old header spellings on a page URL are just a page load now: the
	// held page while held, the shell once not.
	for _, h := range []string{"X-Equin-Await-Release", holdWatchHeader} {
		rec := get("http://alpha.localhost:9000/", map[string]string{h: "held"})
		if rec.Code != http.StatusServiceUnavailable || !strings.Contains(rec.Body.String(), "upgrade") || rec.Header().Get(holdWatchHeader) != "" {
			t.Fatalf("%s on / while held: %d %q, want the held page", h, rec.Code, rec.Body.String())
		}
	}
	fx = newStaticProxy(t)
	for _, h := range []string{"X-Equin-Await-Release", holdWatchHeader} {
		rec := get("http://alpha.localhost:9000/", map[string]string{h: "held"})
		if !strings.Contains(rec.Body.String(), "spa-shell") || rec.Header().Get(holdWatchHeader) != "" {
			t.Fatalf("%s on /: %d %q, want the plain shell", h, rec.Code, rec.Body.String())
		}
	}
}

// The held page on its own path: held, the held page (503 no-store); not
// held, a 302 back to the address the tab was loading — a path of this host
// only.
func TestHeldPageRoute(t *testing.T) {
	fx := newStaticProxy(t)
	get := func(query string) *httptest.ResponseRecorder {
		req := httptest.NewRequest(http.MethodGet, "http://alpha.localhost:9000"+heldPagePath+query, nil)
		rec := httptest.NewRecorder()
		fx.proxy.ServeHTTP(rec, req)
		return rec
	}
	for query, want := range map[string]string{
		"?return=%2Fpages%2Fx%3Fa%3D1":  "/pages/x?a=1",
		"":                              "/",
		"?return=%2F%2Fevil.example":    "/",
		"?return=https%3A%2F%2Fevil":    "/",
		"?return=%2F%5Cevil.example":    "/",
		"?return=%2F%09%2Fevil.example": "/",
		"?return=%2F%09%5Cevil.example": "/",
		"?return=%2F%0A%2Fevil.example": "/",
		"?return=%2Fa%7Fb":              "/",
		"?return=%2F%25zz":              "/",
	} {
		rec := get(query)
		if rec.Code != http.StatusFound || rec.Header().Get("Location") != want || rec.Header().Get("Cache-Control") != "no-store" {
			t.Fatalf("not held %q: %d %v, want 302 to %q, no-store", query, rec.Code, rec.Header(), want)
		}
	}
	if err := fx.reg.Resolve("alpha").StopHeld(context.Background(), "Migrating PostgreSQL 18 → 19"); err != nil {
		t.Fatal(err)
	}
	rec := get("?return=%2Fpages%2Fx")
	body := rec.Body.String()
	if rec.Code != http.StatusServiceUnavailable || rec.Header().Get("Cache-Control") != "no-store" || !strings.Contains(body, "Migrating PostgreSQL 18 → 19") {
		t.Fatalf("held: %d %v %q, want the held page", rec.Code, rec.Header(), body)
	}
	if !strings.Contains(body, `location.pathname === "`+heldPagePath+`"`) || !strings.Contains(body, `.get("`+heldPageReturnParam+`")`) || !strings.Contains(body, "back.origin === location.origin") {
		t.Fatal("the held page must put the return address back in the bar")
	}
}
