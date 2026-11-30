package main

import (
	"bufio"
	"fmt"
	"net"
	"net/http"
	"strconv"
	"sync"
	"testing"
	"time"
)

func isClosed(ch <-chan struct{}) bool {
	select {
	case <-ch:
		return true
	default:
		return false
	}
}

// A handed-off backend takes no new connection, and its idle channel closes
// only once the connections it already holds have ended.
func TestBackendHandOffWaitsForItsConnections(t *testing.T) {
	bk := &backend{}
	req, _ := http.NewRequest(http.MethodGet, "http://wt.localhost/api/x", nil)
	inflight := newOpenConn(connHTTP, req, time.Now())
	if !bk.openHTTP(inflight) {
		t.Fatal("a serving backend refused a request")
	}
	ws := &closeRecorder{}
	if !bk.addWS(ws, &openConn{}) {
		t.Fatal("a serving backend refused a WebSocket")
	}
	idle := bk.handOff()
	if bk.openHTTP(newOpenConn(connHTTP, req, time.Now())) {
		t.Fatal("a handed-off backend took a new request")
	}
	if bk.addWS(&closeRecorder{}, &openConn{}) {
		t.Fatal("a handed-off backend took a new WebSocket")
	}
	if isClosed(idle) {
		t.Fatal("idle while a request and a WebSocket are still proxied")
	}
	bk.closeHTTP(inflight)
	if isClosed(idle) {
		t.Fatal("idle while a WebSocket is still proxied")
	}
	bk.removeWS(ws)
	if !isClosed(idle) {
		t.Fatal("not idle once every connection ended")
	}
	if again := bk.handOff(); !isClosed(again) {
		t.Fatal("a second handOff lost the idle state")
	}
}

func TestBackendHandOffOfAnIdleBackendIsIdleAtOnce(t *testing.T) {
	if !isClosed((&backend{}).handOff()) {
		t.Fatal("a backend with no connection is not idle at hand-off")
	}
}

func testGen(id int, ready bool) *keeperGeneration {
	g := &keeperGeneration{id: id, ready: make(chan struct{}), exited: make(chan struct{})}
	g.outCond = sync.NewCond(&g.outMu)
	if ready {
		close(g.ready)
	}
	return g
}

func relayedPids(g *keeperGeneration) []int {
	g.outMu.Lock()
	defer g.outMu.Unlock()
	var pids []int
	for _, o := range g.out {
		if o.m.T == msgBackendReleased {
			pids = append(pids, o.m.Pid)
		}
	}
	return pids
}

// The keeper releases a backend to the current generation only once EVERY
// older generation still draining has said it no longer proxies to it —
// each once — and a draining generation's exit counts as its word.
func TestKeeperRelaysABackendOnceEveryDrainingGenerationIsIdle(t *testing.T) {
	g1, g2, cur := testGen(1, true), testGen(2, true), testGen(3, true)
	k := &keeper{gens: map[int]*keeperGeneration{1: g1, 2: g2, 3: cur}, current: cur}
	notReady := testGen(4, false) // a successor still booting is no drainer
	k.gens[4] = notReady

	k.mu.Lock()
	g1.idle = map[int]bool{100: true, 200: true}
	k.relayReleasedLocked()
	k.mu.Unlock()
	if p := relayedPids(cur); len(p) != 0 {
		t.Fatalf("released %v while generation 2 may still proxy to them", p)
	}

	k.mu.Lock()
	g2.idle = map[int]bool{100: true}
	k.relayReleasedLocked()
	k.relayReleasedLocked()
	k.mu.Unlock()
	if p := relayedPids(cur); len(p) != 1 || p[0] != 100 {
		t.Fatalf("released %v, want [100] once", p)
	}

	// Generation 2 exits: 200 is free (generation 1 said so, and no one
	// else drains).
	k.mu.Lock()
	delete(k.gens, 2)
	k.relayReleasedLocked()
	k.mu.Unlock()
	if p := relayedPids(cur); len(p) != 2 || p[1] != 200 {
		t.Fatalf("released %v, want [100 200]", p)
	}
}

// End to end: a handover's predecessor kept alive by an idle keep-alive
// connection (it reaches no backend) no longer holds a later hot restart's
// old backend — it is stopped while the predecessor still drains
// (report-1795631244-jxa565: main's old backend outlived its switch by 119 s,
// until the predecessor's 6 min drain ended).
func TestHotRestartAfterAHandoverDoesNotWaitForThePredecessorsIdleConnections(t *testing.T) {
	f := startKeeperFixture(t)
	oldPid, err := f.get("/api/pid")
	if err != nil {
		t.Fatal(err)
	}
	predecessor := f.status().Pid

	// An idle keep-alive connection on the first generation: one request
	// answered, then nothing — it keeps that generation draining.
	c, err := net.Dial("tcp", fmt.Sprintf("127.0.0.1:%d", f.port))
	if err != nil {
		t.Fatal(err)
	}
	defer c.Close()
	fmt.Fprintf(c, "GET /api/pid HTTP/1.1\r\nHost: %s\r\n\r\n", f.host)
	resp, err := http.ReadResponse(bufio.NewReader(c), nil)
	if err != nil || resp.StatusCode != http.StatusOK {
		t.Fatalf("keep-alive request: %v %v", resp, err)
	}
	resp.Body.Close()

	if code, body := f.handover("{}"); code != http.StatusOK {
		t.Fatalf("handover: %d %s", code, body)
	}
	req, _ := http.NewRequest(http.MethodPost, f.url("/gateway/worktrees/wt/restart"), nil)
	req.Host = fmt.Sprintf("localhost:%d", f.port)
	if _, err := do(req); err != nil {
		t.Fatalf("restart: %v", err)
	}
	n, _ := strconv.Atoi(oldPid)
	deadline := time.Now().Add(15 * time.Second)
	for processAlive(n) {
		if time.Now().After(deadline) {
			t.Fatalf("the restarted-away backend %d still runs while the predecessor gateway drains an idle connection", n)
		}
		time.Sleep(50 * time.Millisecond)
	}
	if !processAlive(predecessor) {
		t.Fatal("the predecessor gateway exited: the test proved nothing about its idle connection")
	}
	if newPid, err := f.get("/api/pid"); err != nil || newPid == oldPid {
		t.Fatalf("after the restart: %q (old %s) %v", newPid, oldPid, err)
	}
}

// A generation that becomes current is told of every backend already free:
// a recovered generation (its predecessor died after a release was relayed
// to it) starts with nothing released, and nothing else would tell it until
// the draining generation exits.
func TestKeeperRelaysAgainToANewCurrentGeneration(t *testing.T) {
	draining, dead := testGen(1, true), testGen(2, true)
	k := &keeper{gens: map[int]*keeperGeneration{1: draining, 2: dead}, current: dead}
	k.mu.Lock()
	draining.idle = map[int]bool{100: true}
	k.relayReleasedLocked()
	k.mu.Unlock()
	if p := relayedPids(dead); len(p) != 1 {
		t.Fatalf("released %v to the serving generation, want [100]", p)
	}

	// It dies: until its successor is current, nothing is relayed to it.
	close(dead.exited)
	delete(k.gens, 2)
	k.mu.Lock()
	k.relayReleasedLocked()
	k.mu.Unlock()
	if p := relayedPids(dead); len(p) != 1 {
		t.Fatalf("relayed %v to a dead generation", p)
	}

	recovered := testGen(3, false)
	k.gens[3] = recovered
	k.mu.Lock()
	k.current = recovered
	k.relayReleasedLocked()
	k.mu.Unlock()
	if p := relayedPids(recovered); len(p) != 1 || p[0] != 100 {
		t.Fatalf("released %v to the recovered generation, want [100]", p)
	}
}

// The release waits for the predecessor's own requests to the backend: one
// in flight across the handover still gets its answer from the old backend,
// which is stopped only after it — and then without waiting for the
// predecessor to exit.
func TestHotRestartAfterAHandoverWaitsForThePredecessorsInFlightRequest(t *testing.T) {
	f := startKeeperFixture(t)
	oldPid, err := f.get("/api/pid")
	if err != nil {
		t.Fatal(err)
	}
	predecessor := f.status().Pid
	type answer struct {
		body string
		err  error
		at   time.Time
	}
	held := make(chan answer, 1)
	go func() {
		body, err := f.get("/api/hold") // 4 s on the backend, through the first generation
		held <- answer{body, err, time.Now()}
	}()
	time.Sleep(300 * time.Millisecond)

	if code, body := f.handover("{}"); code != http.StatusOK {
		t.Fatalf("handover: %d %s", code, body)
	}
	req, _ := http.NewRequest(http.MethodPost, f.url("/gateway/worktrees/wt/restart"), nil)
	req.Host = fmt.Sprintf("localhost:%d", f.port)
	if _, err := do(req); err != nil {
		t.Fatalf("restart: %v", err)
	}
	a := <-held
	if a.err != nil || a.body != oldPid {
		t.Fatalf("the request in flight across the handover: %q %v (want the old backend %s)", a.body, a.err, oldPid)
	}
	n, _ := strconv.Atoi(oldPid)
	deadline := time.Now().Add(15 * time.Second)
	for processAlive(n) {
		if time.Now().After(deadline) {
			t.Fatalf("the restarted-away backend %d still runs after the predecessor's last request to it", n)
		}
		time.Sleep(50 * time.Millisecond)
	}
	if !processAlive(predecessor) {
		t.Fatal("the predecessor gateway exited: the release was not what let the backend go")
	}
}
