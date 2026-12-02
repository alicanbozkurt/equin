package main

import (
	"context"
	"errors"
	"fmt"
	"net"
	"net/http"
	"strconv"
	"strings"
	"sync"
)

// ─── what the gateway listens on ─────────────────────────────
//
// -listen is the browser port: required, no default. The port is chosen per
// account by `./equin start` (the first free one of a small range;
// plugins/infra/plugins/launcher/plugins/gateway-port owns the choice)
// and handed down as this flag — a default here would be a second copy of
// that choice, free to drift from it.
//
// Until 2026-12-02 an install that moved off the old fixed port also served
// it for a while (-legacy-listen, research/2026-11-17-global-gateway-port-v2.md
// § 4); that transition is over and the flag is gone.

// listenPlan is -listen, parsed and checked.
type listenPlan struct {
	mainSpec string // the -listen value
	main     []listenAddr
	mainPort int
}

// errListenRequired names the fix: the usual way to hit it is a hand run.
var errListenRequired = errors.New("-listen is required — start the gateway with ./equin start, which passes this " +
	"account's port; to hand-run it, pass e.g. -listen loopback:<port>")

// parseListenFlags checks -listen: present, a host:port with a real port.
func parseListenFlags(listen string) (listenPlan, error) {
	if strings.TrimSpace(listen) == "" {
		return listenPlan{}, errListenRequired
	}
	mainPort, err := listenPort("-listen", listen)
	if err != nil {
		return listenPlan{}, err
	}
	return listenPlan{mainSpec: listen, main: listenAddrs(listen), mainPort: mainPort}, nil
}

// listenPort is the port a listen flag names: 1..65535 (0 — "any port" —
// would leave nothing to tell a child or a browser).
func listenPort(flagName, s string) (int, error) {
	_, p, err := net.SplitHostPort(s)
	if err != nil {
		return 0, fmt.Errorf("%s %q: %w (want loopback:<port>, <host>:<port> or :<port>)", flagName, s, err)
	}
	port, err := strconv.Atoi(p)
	if err != nil || port < 1 || port > 65535 {
		return 0, fmt.Errorf("%s %q: the port must be a number in 1..65535", flagName, s)
	}
	return port, nil
}

// ─── the servers over every listener ─────────────────────────

// serverSet is the gateway's http.Servers, shut down and closed together.
type serverSet []*http.Server

// Shutdown drains every server at once, within ctx.
func (s serverSet) Shutdown(ctx context.Context) error {
	errs := make([]error, len(s))
	var wg sync.WaitGroup
	for i, srv := range s {
		wg.Add(1)
		go func() { defer wg.Done(); errs[i] = srv.Shutdown(ctx) }()
	}
	wg.Wait()
	return errors.Join(errs...)
}

// Close closes every server's listeners and connections.
func (s serverSet) Close() error {
	var errs []error
	for _, srv := range s {
		errs = append(errs, srv.Close())
	}
	return errors.Join(errs...)
}
