package main

import (
	"context"
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"github.com/fsnotify/fsnotify"
)

// CentralRoutes is the in-memory projection of the central-routes manifest
// the central runtime writes on boot, from the routes it actually registered
// (so it always matches the running central's code, whichever checkout last
// built). The manifest declares a singleton backend
// (typically "central") and the path prefixes that should be forwarded to it
// from any host.
type CentralRoutes struct {
	Backend  string
	Prefixes []string
	// When the manifest this projection was read from was written (its
	// mtime): central writes it at boot, so this is when the running central
	// published its routes.
	WrittenAt time.Time
}

// Match returns the backend name if `path` is covered by any prefix in this
// manifest, or "" if the manifest is nil/empty or no prefix matches. Nil
// receivers are valid (return "").
func (c *CentralRoutes) Match(path string) string {
	if c == nil || c.Backend == "" || len(c.Prefixes) == 0 {
		return ""
	}
	for _, p := range c.Prefixes {
		if p == "" {
			continue
		}
		if strings.HasPrefix(path, p) {
			return c.Backend
		}
	}
	return ""
}

// CentralRoutesStore loads and watches the manifest file, swapping the
// in-memory pointer atomically on each reload.
type CentralRoutesStore struct {
	path   string
	routes atomic.Pointer[CentralRoutes]
}

func NewCentralRoutesStore(path string) *CentralRoutesStore {
	return &CentralRoutesStore{path: path}
}

// Get returns the current routes, or nil if the manifest is missing/invalid.
// Lock-free.
func (s *CentralRoutesStore) Get() *CentralRoutes {
	return s.routes.Load()
}

// Load reads the manifest from disk and updates the in-memory pointer.
// Missing file is not an error — it just clears the routes.
func (s *CentralRoutesStore) Load() {
	data, writtenAt, err := readWithModTime(s.path)
	if err != nil {
		if os.IsNotExist(err) {
			s.routes.Store(nil)
			return
		}
		slog.Warn("central routes read failed", "path", s.path, "err", err)
		return
	}
	var raw struct {
		Backend string   `json:"backend"`
		Routes  []string `json:"routes"`
	}
	if err := json.Unmarshal(data, &raw); err != nil {
		slog.Warn("central routes parse failed", "path", s.path, "err", err)
		return
	}
	cr := &CentralRoutes{Backend: raw.Backend, Prefixes: raw.Routes, WrittenAt: writtenAt}
	s.routes.Store(cr)
	slog.Info("central routes loaded",
		"backend", raw.Backend,
		"count", len(raw.Routes),
	)
}

// readWithModTime reads a file and its mtime through one open, so the time
// describes the bytes read (an atomic rename between a stat and a read would
// pair one file's time with another's content).
func readWithModTime(path string) ([]byte, time.Time, error) {
	f, err := os.Open(path)
	if err != nil {
		return nil, time.Time{}, err
	}
	defer f.Close()
	info, err := f.Stat()
	if err != nil {
		return nil, time.Time{}, err
	}
	data, err := io.ReadAll(f)
	if err != nil {
		return nil, time.Time{}, err
	}
	return data, info.ModTime(), nil
}

// Watch blocks until ctx is done, calling Load() on file change. Watches the
// parent directory and filters by basename so that atomic rename writes
// (`tmp` then `rename`) are handled correctly.
func (s *CentralRoutesStore) Watch(ctx context.Context) error {
	parent := filepath.Dir(s.path)
	base := filepath.Base(s.path)
	if err := os.MkdirAll(parent, 0o755); err != nil {
		return err
	}
	s.Load() // initial load

	w, err := fsnotify.NewWatcher()
	if err != nil {
		return err
	}
	defer w.Close()
	if err := w.Add(parent); err != nil {
		return err
	}

	var (
		debounce   *time.Timer
		debounceMu sync.Mutex
	)

	for {
		select {
		case <-ctx.Done():
			return nil
		case ev, ok := <-w.Events:
			if !ok {
				return nil
			}
			if filepath.Base(ev.Name) != base {
				continue
			}
			if ev.Op&(fsnotify.Create|fsnotify.Write|fsnotify.Remove|fsnotify.Rename) == 0 {
				continue
			}
			debounceMu.Lock()
			if debounce != nil {
				debounce.Stop()
			}
			debounce = time.AfterFunc(100*time.Millisecond, s.Load)
			debounceMu.Unlock()
		case err, ok := <-w.Errors:
			if !ok {
				return nil
			}
			slog.Warn("central routes watcher error", "err", err)
		}
	}
}

// centralRouteUnknownReason is the typed refusal of an /api or /ws request on a
// host naming no app whose path no central route covers.
const centralRouteUnknownReason = "central-route-unknown"

// writeCentralRouteUnknown answers a backend path on a host naming no app
// that the central-routes manifest does not cover: 404, JSON
// {reason, route, manifestWrittenAt?, routeCount, message}.
//
// Such a request is a backend (or a tool) calling central through the gateway
// — central's routes are the only API a bare host serves. Before, it got the
// namespace hint "equin gateway. Use <name>.localhost.", which names no cause:
// report-1796590934-fwhjkd, main's new backend calling a route its central
// did not serve yet, read as a gateway routing bug.
func writeCentralRouteUnknown(w http.ResponseWriter, r *http.Request, routes *CentralRoutes) {
	body := map[string]any{
		"reason": centralRouteUnknownReason,
		"route":  r.Method + " " + r.URL.Path,
	}
	// One line under 200 characters: what a caller's error message quotes
	// (the endpoints client's refusalWords).
	var message string
	if routes == nil {
		body["routeCount"] = 0
		message = "Central does not serve this route: the gateway has no central route manifest (central has not booted yet, or never wrote one)."
	} else {
		body["routeCount"] = len(routes.Prefixes)
		written := routes.WrittenAt.UTC().Format(time.RFC3339)
		body["manifestWrittenAt"] = written
		message = "Central does not serve this route: the route manifest it wrote at boot (" + written +
			") lacks it — central runs older code than the caller, or the route does not exist."
	}
	body["message"] = message
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusNotFound)
	_ = json.NewEncoder(w).Encode(body)
}
