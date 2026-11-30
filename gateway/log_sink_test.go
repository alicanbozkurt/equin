package main

import (
	"context"
	"encoding/json"
	"os"
	"os/exec"
	"path/filepath"
	"reflect"
	"strconv"
	"strings"
	"syscall"
	"testing"
	"time"
)

// The entry the writer builds is the shape the TypeScript side reads:
// testdata/service-log-detached-entry.json is parsed by the kind's own test
// (plugins/debug/plugins/service-log-detached/core/kind.test.ts).
func TestServiceLogDetachedEntryMatchesTheGolden(t *testing.T) {
	last := int64(1794949449000)
	d := serviceLogDetached{
		Service:          "postgres",
		Reason:           detachedNoWriter,
		RelayExit:        "exit status 3",
		Sink:             "/x/logs/gateway/services/postgres.fifo",
		LogPath:          "/x/logs/gateway/services/postgres.log",
		LogLastWrittenAt: &last,
		DetectedAt:       1796062000000,
		LogTail:          []string{"2026-11-17 22:04:09.762 CET [43153] LOG:  connection received: host=[local]"},
	}
	got, err := json.Marshal(newServiceLogDetachedEntry(d, 1234, "/repo"))
	if err != nil {
		t.Fatal(err)
	}
	want, err := os.ReadFile(filepath.Join("testdata", "service-log-detached-entry.json"))
	if err != nil {
		t.Fatal(err)
	}
	var g, w any
	if err := json.Unmarshal(got, &g); err != nil {
		t.Fatal(err)
	}
	if err := json.Unmarshal(want, &w); err != nil {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(g, w) {
		t.Fatalf("entry drifted from testdata/service-log-detached-entry.json:\n got %s", got)
	}
}

// runningSinkService is a running service whose probe answers, supervised
// with a log dir and an outbox of its own.
func runningSinkService(t *testing.T, start string) (*Supervisor, *Service) {
	t.Helper()
	svc := newTestService("svc", []string{"/bin/sh", "-c", start}, &scriptedProbe{})
	svc.config.Log = serviceLogPipe
	sup := &Supervisor{services: []*Service{svc}, env: testChildEnv(t), logDir: t.TempDir(), outboxDir: t.TempDir()}
	t.Cleanup(sup.relays.Wait)
	return sup, svc
}

// relayPids lists the relays reading this sink (test-only: by argv).
func relayPids(t *testing.T, sink logSink) []int {
	t.Helper()
	out, _ := exec.Command("pgrep", "-f", "--", logRelayFlag+" "+sink.Log).Output()
	var pids []int
	for _, f := range strings.Fields(string(out)) {
		pid, err := strconv.Atoi(f)
		if err != nil {
			t.Fatal(err)
		}
		pids = append(pids, pid)
	}
	return pids
}

// The 2026-11-17 incident, replayed: the relay reading a running daemon's
// output is killed. The sink then has no reader; the watchdog's next look
// starts a relay, and the daemon's later lines reach the log again — the same
// daemon, never restarted.
func TestAKilledRelayIsReplacedAndTheDaemonKeepsLogging(t *testing.T) {
	// A daemon writing a numbered line every 50 ms, for 20 s at most.
	sup, svc := runningSinkService(t, `(i=0; while [ $i -lt 400 ]; do echo "tick $i"; i=$((i+1)); sleep 0.05; done) >&3 2>&1 </dev/null &
echo $! >"$TMPDIR_DAEMON_PID"`)
	pidFile := filepath.Join(t.TempDir(), "daemon.pid")
	svc.config.Start = []string{"/bin/sh", "-c", strings.ReplaceAll(svc.config.Start[2], `"$TMPDIR_DAEMON_PID"`, pidFile)}
	if _, err := sup.execStartCommand(context.Background(), svc.config); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		if b, err := os.ReadFile(pidFile); err == nil {
			if pid, err := strconv.Atoi(strings.TrimSpace(string(b))); err == nil {
				_ = syscall.Kill(pid, syscall.SIGKILL)
			}
		}
	})
	svc.setState(ServiceRunning)
	sink := serviceLogSink(sup.logDir, "svc")
	logged := func(sub string) func() bool {
		return func() bool { b, _ := os.ReadFile(sink.Log); return strings.Contains(string(b), sub) }
	}
	waitFor(t, "the first ticks", logged("tick 2\n"))

	pids := relayPids(t, sink)
	if len(pids) != 1 {
		t.Fatalf("relays = %v, want one", pids)
	}
	if err := syscall.Kill(pids[0], syscall.SIGKILL); err != nil {
		t.Fatal(err)
	}
	waitFor(t, "the sink to lose its reader", func() bool {
		r, err := probeSinkReader(sink.Fifo)
		return err == nil && r == sinkUnread
	})

	sup.checkLogSink(svc)
	b, _ := os.ReadFile(sink.Log)
	before := strings.Count(string(b), "\n")
	waitFor(t, "lines after the new relay", func() bool {
		b, _ := os.ReadFile(sink.Log)
		return strings.Count(string(b), "\n") > before+3
	})
	if svc.isLogDetached() {
		t.Fatal("a replaced relay marked the log detached")
	}
	if es := readOutbox[serviceLogDetached](t, sup.outboxDir); len(es) != 0 {
		t.Fatalf("filed %d entries for a relay that was replaced", len(es))
	}
}

// A running service whose daemon does not write into its sink (started by a
// gateway from before it — today's postmaster) cannot be relayed: the relay
// the watchdog starts finds no writer, and that is filed, once.
func TestADaemonOutsideTheSinkIsReportedOnce(t *testing.T) {
	sup, svc := runningSinkService(t, "true")
	svc.setState(ServiceRunning)
	logPath := serviceLogPath(sup.logDir, "svc")
	if err := os.MkdirAll(filepath.Dir(logPath), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(logPath, []byte("svc: last words\n"), 0o644); err != nil {
		t.Fatal(err)
	}

	sup.checkLogSink(svc)
	waitFor(t, "the log to be marked detached", svc.isLogDetached)
	es := readOutbox[serviceLogDetached](t, sup.outboxDir)
	if len(es) != 1 {
		t.Fatalf("outbox holds %d entries, want 1", len(es))
	}
	d := es[0].Data
	if es[0].Kind != serviceLogDetachedKind || d.Reason != detachedNoWriter || d.RelayExit != "exit status 3" {
		t.Fatalf("entry = %+v", es[0])
	}
	if d.LogLastWrittenAt == nil || !reflect.DeepEqual(d.LogTail, []string{"svc: last words"}) {
		t.Fatalf("log facts = %v %v", d.LogLastWrittenAt, d.LogTail)
	}

	// Detached: the next ticks start no relay and file nothing more.
	sup.checkLogSink(svc)
	time.Sleep(300 * time.Millisecond)
	if es := readOutbox[serviceLogDetached](t, sup.outboxDir); len(es) != 1 {
		t.Fatalf("outbox holds %d entries after another tick, want 1", len(es))
	}
	if pids := relayPids(t, serviceLogSink(sup.logDir, "svc")); len(pids) != 0 {
		t.Fatalf("relays left running: %v", pids)
	}
}

// Two relays for one sink: the second finds the first reading and steps
// aside, so a sink is never read by two (each would get some of the lines).
func TestASecondRelayStepsAside(t *testing.T) {
	sup, _ := runningSinkService(t, "true")
	sink := serviceLogSink(sup.logDir, "svc")
	first, err := startLogRelay(sup.env, sink)
	if err != nil || first == nil {
		t.Fatalf("first relay: %v %v", first, err)
	}
	t.Cleanup(func() { first.release(); <-first.ended })
	second, err := startLogRelay(sup.env, sink)
	if err != nil {
		t.Fatal(err)
	}
	if second != nil {
		second.release()
		t.Fatal("a second relay read the sink beside the first")
	}
}

// The sink's write end a daemon gets is blocking: O_NONBLOCK lives on the
// open file description the daemon shares, and with it a write to a relay
// that lags fails with EAGAIN — a dropped line — instead of waiting.
func TestTheDaemonsSinkWriterIsBlocking(t *testing.T) {
	sup, _ := runningSinkService(t, "true")
	sink := serviceLogSink(sup.logDir, "svc")
	relay, err := startLogRelay(sup.env, sink)
	if err != nil || relay == nil {
		t.Fatalf("relay: %v %v", relay, err)
	}
	t.Cleanup(func() { relay.release(); <-relay.ended })
	w, err := openSinkWriter(sink.Fifo)
	if err != nil {
		t.Fatal(err)
	}
	defer w.Close()
	flags, _, errno := syscall.Syscall(syscall.SYS_FCNTL, w.Fd(), syscall.F_GETFL, 0)
	if errno != 0 {
		t.Fatal(errno)
	}
	if flags&syscall.O_NONBLOCK != 0 {
		t.Fatal("the daemon's sink writer is non-blocking")
	}
}
