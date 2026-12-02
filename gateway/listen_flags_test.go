package main

import (
	"encoding/json"
	"errors"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"slices"
	"strconv"
	"strings"
	"testing"
)

func TestParseListenFlags(t *testing.T) {
	if _, err := parseListenFlags(""); !errors.Is(err, errListenRequired) {
		t.Fatalf("no -listen: %v, want errListenRequired", err)
	}
	for _, bad := range []string{
		"loopback",       // no port
		"loopback:0",     // "any port": nothing to hand a child
		"loopback:http",  // not a number
		"loopback:70000", // out of range
	} {
		if _, err := parseListenFlags(bad); err == nil {
			t.Errorf("parseListenFlags(%q) accepted", bad)
		}
	}

	plan, err := parseListenFlags("loopback:8700")
	if err != nil {
		t.Fatal(err)
	}
	if plan.mainPort != 8700 || len(plan.main) != 2 || plan.mainSpec != "loopback:8700" {
		t.Fatalf("loopback: %+v", plan)
	}
	if plan, err = parseListenFlags(":8701"); err != nil || plan.mainPort != 8701 {
		t.Fatalf("wildcard: %+v %v", plan, err)
	}
}

// inheritFixture is a keeperClient whose init hands it the given open
// listeners, as the keeper's would.
func inheritFixture(t *testing.T, ls ...net.Listener) *keeperClient {
	t.Helper()
	kc := &keeperClient{}
	for i, l := range ls {
		f, err := l.(*net.TCPListener).File()
		if err != nil {
			t.Fatal(err)
		}
		kc.fds = append(kc.fds, f)
		kc.init.Listeners = append(kc.init.Listeners, listenerInfo{Addr: l.Addr().String(), Fd: i})
	}
	return kc
}

func listenLoopback(t *testing.T) (net.Listener, string) {
	t.Helper()
	l, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = l.Close() })
	return l, l.Addr().String()
}

func addrsOf(ls []net.Listener) []string {
	var out []string
	for _, l := range ls {
		out = append(out, l.Addr().String())
	}
	return out
}

func TestInheritedListeners(t *testing.T) {
	mainL, mainAddr := listenLoopback(t)
	strayL, strayAddr := listenLoopback(t)

	plan, err := parseListenFlags(mainAddr)
	if err != nil {
		t.Fatal(err)
	}
	ls, err := inheritFixture(t, mainL).inheritedListeners(plan)
	if err != nil {
		t.Fatal(err)
	}
	if !slices.Equal(addrsOf(ls), []string{mainAddr}) {
		t.Fatalf("inherited %v", addrsOf(ls))
	}
	for _, l := range ls {
		_ = l.Close()
	}

	// A socket -listen does not name (a keeper from a launch that listened on
	// more): the argv and the keeper disagree, and only a restart fixes it.
	if _, err := inheritFixture(t, mainL, strayL).inheritedListeners(plan); err == nil ||
		!strings.Contains(err.Error(), strayAddr) || !strings.Contains(err.Error(), "restart of the keeper") {
		t.Fatalf("stray socket: %v", err)
	}

	// The main socket missing is fatal.
	if _, err := inheritFixture(t, strayL).inheritedListeners(plan); err == nil ||
		!strings.Contains(err.Error(), "-listen") {
		t.Fatalf("main missing: %v", err)
	}
}

func TestIdentityEndpoint(t *testing.T) {
	p := newTestProxy(t, "")
	p.identity = &gatewayIdentity{Product: productName, UID: os.Getuid(), DataDir: "/data", Port: 8700}
	req := httptest.NewRequest(http.MethodGet, "http://localhost:8700/gateway/identity", nil)
	rec := httptest.NewRecorder()
	p.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("identity: %d %s", rec.Code, rec.Body)
	}
	var got map[string]any
	if err := json.Unmarshal(rec.Body.Bytes(), &got); err != nil {
		t.Fatal(err)
	}
	want := map[string]any{"product": "equin", "uid": float64(os.Getuid()), "dataDir": "/data", "port": float64(8700)}
	if len(got) != len(want) {
		t.Fatalf("identity = %v, want %v", got, want)
	}
	for k, v := range want {
		if got[k] != v {
			t.Fatalf("identity = %v, want %v", got, want)
		}
	}

	// Owner-only, like every /gateway/* route.
	req = httptest.NewRequest(http.MethodGet, "http://localhost:8700/gateway/identity", nil)
	req.Header.Set("Sec-Fetch-Site", "cross-site")
	rec = httptest.NewRecorder()
	p.ServeHTTP(rec, req)
	if rec.Code != http.StatusForbidden {
		t.Fatalf("cross-site identity: %d", rec.Code)
	}
}

func TestChildEnvCarriesTheGatewayPort(t *testing.T) {
	// A starter's own value never reaches a child: the gateway's wins.
	captured, _ := NewChildEnv([]string{"PATH", "EQUIN_*"}, []string{"PATH=/bin", "EQUIN_GATEWAY_PORT=8709"})
	env := runtimeChildEnv(captured, 8702).With()
	var ports []string
	for _, kv := range env {
		if v, ok := strings.CutPrefix(kv, "EQUIN_GATEWAY_PORT="); ok {
			ports = append(ports, v)
		}
	}
	if !slices.Equal(ports, []string{strconv.Itoa(8702)}) {
		t.Fatalf("EQUIN_GATEWAY_PORT entries %v in %v, want exactly [8702]", ports, env)
	}
	if !slices.Contains(env, "PATH=/bin") {
		t.Fatalf("the captured base was dropped: %v", env)
	}
}
