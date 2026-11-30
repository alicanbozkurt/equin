package main

import (
	"context"
	"encoding/json"
	"errors"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// holdFixture is one supervised service whose daemon is a listener the test
// owns (closing it is the holder stopping the daemon), whose start command
// counts its runs in a file, and whose outbox records any outage filed.
type holdFixture struct {
	sup     *Supervisor
	svc     *Service
	sock    string
	l       net.Listener
	starts  string
	outbox  string
	ctx     context.Context
	cancelF context.CancelFunc
}

func newHoldFixture(t *testing.T) *holdFixture {
	t.Helper()
	dir := shortTempDir(t)
	f := &holdFixture{
		sock:   filepath.Join(dir, "svc.sock"),
		starts: filepath.Join(t.TempDir(), "starts"),
		outbox: t.TempDir(),
	}
	f.listen(t)
	f.svc = newTestService("pg", []string{"/bin/sh", "-c", "echo x >> " + f.starts}, UnixProbe{Path: f.sock})
	f.sup = &Supervisor{services: []*Service{f.svc}, env: testChildEnv(t), logDir: t.TempDir(), outboxDir: f.outbox}
	t.Cleanup(f.sup.relays.Wait)
	f.ctx, f.cancelF = context.WithCancel(context.Background())
	t.Cleanup(func() { f.cancelF(); f.sup.StopAll(); f.closeDaemon() })
	if err := f.sup.StartAll(f.ctx); err != nil {
		t.Fatalf("StartAll: %v", err)
	}
	return f
}

func (f *holdFixture) listen(t *testing.T) {
	t.Helper()
	_ = os.Remove(f.sock)
	l, err := net.Listen("unix", f.sock)
	if err != nil {
		t.Fatalf("listen: %v", err)
	}
	f.l = l
}

func (f *holdFixture) closeDaemon() {
	if f.l != nil {
		_ = f.l.Close()
		f.l = nil
	}
}

func (f *holdFixture) startRuns(t *testing.T) int {
	t.Helper()
	b, err := os.ReadFile(f.starts)
	if err != nil {
		t.Fatalf("read start count: %v", err)
	}
	return strings.Count(string(b), "x")
}

func (f *holdFixture) outboxEntries(t *testing.T) int {
	t.Helper()
	return len(readOutboxKind[serviceDown](t, f.outbox, serviceDownKind))
}

// A held service whose daemon is stopped is left down: the watchdog's check
// neither re-runs the start command nor files an outage. Before, nothing could
// stand it down, and a Postgres stopped for its upgrade was started again
// within one watchdog interval.
func TestServiceHoldStandsWatchdogDown(t *testing.T) {
	f := newHoldFixture(t)
	snap, err := f.sup.Hold(context.Background(), "pg", "Migrating PostgreSQL 18 → 19")
	if err != nil {
		t.Fatalf("Hold: %v", err)
	}
	if snap.State != "held" || snap.Held == nil || snap.Held.Reason != "Migrating PostgreSQL 18 → 19" || snap.Held.Since.IsZero() {
		t.Fatalf("snapshot = %+v, want held with its reason and since", snap)
	}
	f.closeDaemon()

	if !f.sup.watchOnce(f.ctx, f.svc, nil) {
		t.Fatal("a held service's check must not end the watchdog")
	}
	if n := f.startRuns(t); n != 1 {
		t.Fatalf("start command ran %d times, want 1 (boot only)", n)
	}
	if n := f.outboxEntries(t); n != 0 {
		t.Fatalf("outbox has %d entries, want none: a held service is down on purpose", n)
	}

	// /status names the hold.
	encoded, err := json.Marshal(*f.sup.Get("pg"))
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(string(encoded), `"state":"held"`) || !strings.Contains(string(encoded), `"reason":"Migrating PostgreSQL 18 → 19"`) {
		t.Fatalf("status JSON = %s, want the held state and its reason", encoded)
	}

	// Holding again keeps the hold's since and takes the new reason.
	again, err := f.sup.Hold(context.Background(), "pg", "still migrating")
	if err != nil {
		t.Fatal(err)
	}
	if again.Held.Reason != "still migrating" || !again.Held.Since.Equal(snap.Held.Since) {
		t.Fatalf("re-hold = %+v, want the new reason and the first since", again.Held)
	}
}

// Release runs the start command, waits for readiness and re-arms the
// watchdog, filing no outage.
func TestServiceReleaseRestartsAndRearms(t *testing.T) {
	f := newHoldFixture(t)
	if _, err := f.sup.Hold(context.Background(), "pg", "upgrade"); err != nil {
		t.Fatal(err)
	}
	f.closeDaemon()
	f.listen(t) // the daemon the start command would bring back

	snap, err := f.sup.Release(context.Background(), "pg")
	if err != nil {
		t.Fatalf("Release: %v", err)
	}
	if snap.State != "running" || snap.Held != nil {
		t.Fatalf("snapshot = %+v, want running with no hold", snap)
	}
	if n := f.startRuns(t); n != 2 {
		t.Fatalf("start command ran %d times, want 2 (boot + release)", n)
	}
	f.svc.mu.Lock()
	armed := f.svc.watchStop != nil
	f.svc.mu.Unlock()
	if !armed {
		t.Fatal("the watchdog must be armed after a release")
	}
	if n := f.outboxEntries(t); n != 0 {
		t.Fatalf("outbox has %d entries, want none", n)
	}

	// A release of a service not held is refused, and changes nothing.
	if _, err := f.sup.Release(context.Background(), "pg"); !errors.Is(err, ErrServiceNotHeld) {
		t.Fatalf("second Release err = %v, want ErrServiceNotHeld", err)
	}
	if _, err := f.sup.Hold(context.Background(), "nope", "x"); !errors.Is(err, ErrUnknownService) {
		t.Fatalf("Hold(unknown) err = %v, want ErrUnknownService", err)
	}
}

// A service whose watchdog ended (left Crashed) gets a new watchdog from its
// release: the ended one cleared itself.
func TestServiceReleaseAfterCrashRearmsWatchdog(t *testing.T) {
	f := newHoldFixture(t)
	f.svc.mu.Lock()
	stop := f.svc.watchStop
	f.svc.mu.Unlock()
	// The daemon dies and the watchdog's re-start fails to bring it back.
	f.closeDaemon()
	f.svc.config.Start = []string{"/bin/sh", "-c", "exit 1"}
	if f.sup.watchOnce(f.ctx, f.svc, stop) {
		t.Fatal("a failed re-start must end the watchdog")
	}
	f.svc.mu.Lock()
	cleared := f.svc.watchStop == nil
	f.svc.mu.Unlock()
	if !cleared {
		t.Fatal("an ended watchdog must clear itself")
	}

	f.svc.config.Start = []string{"/bin/sh", "-c", "exit 0"}
	if _, err := f.sup.Hold(context.Background(), "pg", "repair"); err != nil {
		t.Fatal(err)
	}
	f.listen(t)
	if _, err := f.sup.Release(context.Background(), "pg"); err != nil {
		t.Fatalf("Release: %v", err)
	}
	f.svc.mu.Lock()
	armed := f.svc.watchStop != nil
	f.svc.mu.Unlock()
	if !armed {
		t.Fatal("the release must arm a new watchdog")
	}
}

// A handover carries a hold: the successor adopts the service held, without
// probing or starting it.
func TestServiceHoldSurvivesHandover(t *testing.T) {
	f := newHoldFixture(t)
	if _, err := f.sup.Hold(context.Background(), "pg", "upgrade"); err != nil {
		t.Fatal(err)
	}
	st := exportState(NewRegistry(&Config{RegistryDir: t.TempDir()}), nil, f.sup)
	raw, err := json.Marshal(st)
	if err != nil {
		t.Fatal(err)
	}
	var got generationState
	if err := json.Unmarshal(raw, &got); err != nil {
		t.Fatal(err)
	}

	// The successor: its start command would fail, so a start would show.
	succ := newTestService("pg", []string{"/bin/sh", "-c", "exit 1"}, UnixProbe{Path: filepath.Join(t.TempDir(), "none.sock")})
	sup2 := &Supervisor{services: []*Service{succ}, env: testChildEnv(t), logDir: t.TempDir()}
	t.Cleanup(sup2.relays.Wait)
	ctx, cancel := context.WithCancel(context.Background())
	defer func() { cancel(); sup2.StopAll() }()
	if err := sup2.AdoptAll(ctx, got.HeldServices); err != nil {
		t.Fatalf("AdoptAll: %v", err)
	}
	snap := sup2.Get("pg")
	if snap.State != "held" || snap.Held == nil || snap.Held.Reason != "upgrade" {
		t.Fatalf("adopted = %+v, want held with the predecessor's reason", snap)
	}
}

func postGateway(p *Proxy, path string) *httptest.ResponseRecorder {
	req := httptest.NewRequest(http.MethodPost, "http://localhost:9000"+path, nil)
	rec := httptest.NewRecorder()
	p.ServeHTTP(rec, req)
	return rec
}

func TestServiceHoldRoutes(t *testing.T) {
	f := newHoldFixture(t)
	fx := newStaticProxy(t)
	fx.proxy.sup = f.sup

	if rec := postGateway(fx.proxy, "/gateway/services/pg/hold"); rec.Code != http.StatusBadRequest {
		t.Fatalf("hold without reason = %d, want 400", rec.Code)
	}
	if rec := postGateway(fx.proxy, "/gateway/services/nope/hold?reason=x"); rec.Code != http.StatusNotFound {
		t.Fatalf("hold of unknown = %d, want 404", rec.Code)
	}
	if rec := postGateway(fx.proxy, "/gateway/services/pg/release"); rec.Code != http.StatusConflict {
		t.Fatalf("release of a running service = %d, want 409", rec.Code)
	}
	rec := postGateway(fx.proxy, "/gateway/services/pg/hold?reason=Migrating+PostgreSQL+18+%E2%86%92+19")
	if rec.Code != http.StatusOK {
		t.Fatalf("hold = %d %q", rec.Code, rec.Body.String())
	}
	var snap ServiceSnapshot
	if err := json.Unmarshal(rec.Body.Bytes(), &snap); err != nil {
		t.Fatal(err)
	}
	if snap.State != "held" || snap.Held.Reason != "Migrating PostgreSQL 18 → 19" {
		t.Fatalf("hold answered %+v", snap)
	}
	rec = postGateway(fx.proxy, "/gateway/services/pg/release")
	if rec.Code != http.StatusOK {
		t.Fatalf("release = %d %q", rec.Code, rec.Body.String())
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &snap); err != nil {
		t.Fatal(err)
	}
	if snap.State != "running" {
		t.Fatalf("release answered %+v", snap)
	}
}
