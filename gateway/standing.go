package main

// A STANDING response is an HTTP response that never ends on its own: a
// stream the client holds open to be told things, and reopens when it ends.
// The backend marks one with standingHeader (the gateway strips it before
// the client sees the response).
//
// The drain's model splits a backend's connections in two. A request is
// bounded: a hot restart waits for it (drainTimeout) so it finishes on the
// backend that started it instead of resetting into a 502. A WebSocket is
// not: it is cut at the swap (retire) and its client reconnects to the
// successor. A standing response is HTTP on the wire and a WebSocket in
// kind, so without the mark it was waited on — the full 30 s, on every
// switch, ending in the drain timeout's cut anyway. Since 2026-12-06 every
// Claude Code session holds one to main (its MCP `subscriptions/listen`
// stream, protocol 2026-07-28), so every main switch kept the old backend
// 30 s past its swap (report-1795631244-jxa565: 16–22 s past the slot's
// switch, four switches in a row).
//
// So a standing response is cut where a WebSocket is closed: when b is
// retired (a hot restart's swap, or the drain of a backend adopted from an
// older generation) and when a handover's successor takes b over (handOff),
// and at once when it is marked on a backend that already retired. Cutting
// it aborts the response (the reverse proxy's http.ErrAbortHandler: the
// client connection is closed), which a client reads as the stream ending —
// it reconnects, through the gateway, to the backend now serving.
//
// Mirrored by STANDING_RESPONSE_HEADER (plugins/framework/plugins/http-router/core),
// pinned by the http-router:gateway-in-sync check.
const standingHeader = "X-Equin-Standing"

// markStanding records that c's response is standing. Called when the
// response's headers arrive (countingResponse.WriteHeader). On a backend that
// no longer serves, c is cut at once: retire or handOff already ran, and
// nothing would cut it later.
func (b *backend) markStanding(c *openConn) {
	b.connMu.Lock()
	if _, open := b.httpConns[c]; !open {
		b.connMu.Unlock()
		return
	}
	c.standing = true
	var cut []*openConn
	if b.retired || b.handedOff {
		cut = b.takeStandingLocked()
	}
	b.connMu.Unlock()
	cutStanding(cut)
}

// takeStandingLocked lists the standing responses to cut. Called with connMu
// held; they stay in httpConns until their handler returns (closeHTTP).
func (b *backend) takeStandingLocked() []*openConn {
	var out []*openConn
	for c := range b.httpConns {
		if c.standing {
			out = append(out, c)
		}
	}
	return out
}

// cutStanding cancels each response's proxied request: the reverse proxy
// stops copying it and aborts the client's response. Idempotent per
// connection (a context's cancel is).
func cutStanding(conns []*openConn) {
	for _, c := range conns {
		if c.cut != nil {
			c.cut()
		}
	}
}
