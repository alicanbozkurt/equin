package main

import (
	"bufio"
	"context"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"sync/atomic"
	"testing"
	"time"
)

// openTestHTTP records an in-flight request on bk with a cut that counts.
func openTestHTTP(t *testing.T, bk *backend) (*openConn, *atomic.Int32) {
	t.Helper()
	var cuts atomic.Int32
	c := &openConn{kind: connHTTP, cut: func() { cuts.Add(1) }}
	if !bk.openHTTP(c) {
		t.Fatal("a serving backend refused a request")
	}
	return c, &cuts
}

// A standing response is not a request the drain waits on, and retiring the
// backend cuts it (and only it).
func TestStandingResponseIsNotDrainedAndIsCutAtRetire(t *testing.T) {
	bk := &backend{}
	request, requestCuts := openTestHTTP(t, bk)
	stream, streamCuts := openTestHTTP(t, bk)
	bk.markStanding(stream)
	if n := bk.httpCount(); n != 1 {
		t.Fatalf("httpCount = %d, want 1 (the standing response is not waited on)", n)
	}
	if bk.conns() != 2 {
		t.Fatalf("conns = %d, want 2 (a standing response is still a connection)", bk.conns())
	}
	if streamCuts.Load() != 0 {
		t.Fatal("a standing response on a serving backend was cut")
	}
	if n := bk.retire(); n.standing != 1 || n.ws != 0 {
		t.Fatalf("retire = %+v, want 1 standing cut", n)
	}
	if streamCuts.Load() != 1 || requestCuts.Load() != 0 {
		t.Fatalf("cuts: stream %d, request %d; want 1, 0", streamCuts.Load(), requestCuts.Load())
	}
	bk.closeHTTP(stream)
	bk.closeHTTP(request)
	if bk.conns() != 0 {
		t.Fatalf("conns = %d after both ended", bk.conns())
	}
}

// A response marked standing on a backend already retired (its headers came
// after the swap) is cut at once: nothing later would.
func TestStandingResponseOnARetiredBackendIsCutAtOnce(t *testing.T) {
	bk := &backend{}
	stream, cuts := openTestHTTP(t, bk)
	bk.retire()
	bk.markStanding(stream)
	if cuts.Load() != 1 {
		t.Fatalf("cuts = %d, want 1", cuts.Load())
	}
	// A connection no longer recorded (its handler returned) is not marked.
	gone := &openConn{cut: func() { t.Fatal("cut a connection that already ended") }}
	bk.markStanding(gone)
}

// A handover's hand-off cuts the standing responses it proxies, so its idle
// comes once they end rather than at the handover's budget.
func TestHandOffCutsStandingResponses(t *testing.T) {
	bk := &backend{}
	stream, cuts := openTestHTTP(t, bk)
	bk.markStanding(stream)
	idle := bk.handOff()
	if cuts.Load() != 1 {
		t.Fatalf("cuts = %d, want 1", cuts.Load())
	}
	if isClosed(idle) {
		t.Fatal("idle before the cut response's handler returned")
	}
	bk.closeHTTP(stream)
	if !isClosed(idle) {
		t.Fatal("not idle once the cut response ended")
	}
}

// End to end through the real proxy path: a backend answering one standing
// stream and one slow bounded request. The drain counts only the bounded one;
// retire ends the stream at the client (which then reconnects) while the
// bounded request still gets its whole answer, and the standing mark never
// reaches the client.
func TestStandingStreamEndsAtRetireWhileARequestFinishes(t *testing.T) {
	sock := filepath.Join(shortTempDir(t), "b.sock")
	ln, err := net.Listen("unix", sock)
	if err != nil {
		t.Fatal(err)
	}
	release := make(chan struct{})
	backendSrv := &http.Server{Handler: http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/api/listen":
			w.Header().Set("Content-Type", "text/event-stream")
			w.Header().Set(standingHeader, "1")
			w.WriteHeader(http.StatusOK)
			_, _ = io.WriteString(w, ": open\n\n")
			w.(http.Flusher).Flush()
			<-r.Context().Done()
		case "/api/slow":
			<-release
			_, _ = io.WriteString(w, "done")
		}
	})}
	go func() { _ = backendSrv.Serve(ln) }()
	t.Cleanup(func() { _ = backendSrv.Close() })

	bk := &backend{socketPath: sock, proxy: newReverseProxy(sock)}
	front := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !bk.serveHTTP(w, r) {
			http.Error(w, "handed over", http.StatusBadGateway)
		}
	}))
	t.Cleanup(front.Close)

	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	req, _ := http.NewRequestWithContext(ctx, http.MethodPost, front.URL+"/api/listen", nil)
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer res.Body.Close()
	if res.Header.Get(standingHeader) != "" {
		t.Fatal("the standing mark reached the client")
	}
	line, err := bufio.NewReader(res.Body).ReadString('\n')
	if err != nil || !strings.HasPrefix(line, ": open") {
		t.Fatalf("first line %q, %v", line, err)
	}

	slow := make(chan string, 1)
	go func() {
		r, err := http.Get(front.URL + "/api/slow")
		if err != nil {
			slow <- "error: " + err.Error()
			return
		}
		b, _ := io.ReadAll(r.Body)
		_ = r.Body.Close()
		slow <- string(b)
	}()
	deadline := time.Now().Add(5 * time.Second)
	for bk.conns() < 2 {
		if time.Now().After(deadline) {
			t.Fatalf("conns = %d, want 2", bk.conns())
		}
		time.Sleep(10 * time.Millisecond)
	}
	if n := bk.httpCount(); n != 1 {
		t.Fatalf("httpCount = %d, want 1: the drain must wait on the request only", n)
	}

	if n := bk.retire(); n.standing != 1 {
		t.Fatalf("retire cut %d standing responses, want 1", n.standing)
	}
	ended := make(chan error, 1)
	go func() {
		_, err := io.Copy(io.Discard, res.Body)
		ended <- err
	}()
	select {
	case <-ended:
	case <-time.After(5 * time.Second):
		t.Fatal("the standing stream was not ended at retire")
	}

	close(release)
	if got := <-slow; got != "done" {
		t.Fatalf("the bounded request across the retire got %q, want its whole answer", got)
	}
	deadline = time.Now().Add(5 * time.Second)
	for bk.conns() != 0 {
		if time.Now().After(deadline) {
			t.Fatalf("conns = %d after both ended", bk.conns())
		}
		time.Sleep(10 * time.Millisecond)
	}
}
