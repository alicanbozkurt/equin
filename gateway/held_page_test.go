package main

import (
	"context"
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
	if !strings.Contains(body, awaitReleaseHeader) {
		t.Fatal("the held page must wait on its release")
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
	req := httptest.NewRequest(http.MethodGet, "http://alpha.localhost:9000/pages/x", nil).WithContext(ctx)
	req.Header.Set(awaitReleaseHeader, "1")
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
