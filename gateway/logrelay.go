package main

import (
	"bufio"
	"errors"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"syscall"
	"time"
)

// Service log relay.
//
// A supervised service (Postgres, PgBouncer) is a daemon that OUTLIVES the
// gateway: a gateway restart reattaches to it. So its output cannot be a pipe
// into the gateway process — the first gateway restart would cut it. Instead
// its output goes into the service's log SINK, a named pipe (FIFO) at a fixed
// path beside its log (`services/<service>.fifo`), and a relay — a detached
// copy of this binary in relay mode (`gateway -log-relay <log path>`) — reads
// the sink and writes it through the same rotatingWriter (and bound) as every
// other gateway channel.
//
// A named pipe, not an anonymous one, because the READER must be replaceable.
// An anonymous pipe's read end lives only in the relay: once that relay dies
// (killed by hand on 2026-11-17 to free the data-root lock it then held) the
// pipe is widowed for the daemon's whole life — every line after is dropped
// with EPIPE, and nothing can ever read it again. Postgres's log stopped for
// 13 days that way while the postmaster kept running. A FIFO is opened by
// path: a new relay opens it and the daemon's very next write reaches it.
// The supervisor's watchdog checks on every tick that the sink has a reader
// (checkLogSink, supervisor.go) and starts a relay when it has none; a daemon
// that does not write into the sink at all (started by an older gateway, onto
// an anonymous pipe) is reported, since only a restart can move it onto one.
//
// At most one relay reads a sink: a relay takes the sink's lock
// (`services/<service>.relay.lock`) before opening it, and exits saying
// relayBusyLine when another holds it. A relay reads until no process holds
// the sink's write end any more (the daemon has exited), then exits.
//
// That keeps the daemon from ever owning a log FILE: its log's bound is the
// writer's, by construction. (The trade, shared with Postgres's own
// logging_collector: a relay that stops reading would block the daemon's
// stderr writes once the pipe buffer fills. The relay does nothing but append
// to a local file. With NO reader, a write fails at once with EPIPE — Postgres
// and PgBouncer ignore SIGPIPE — so a dead relay costs lines, never the daemon.)

// logRelayFlag is the argv[1] that selects relay mode. Checked before the
// gateway's own flag set is parsed: relay mode takes no other flag.
const logRelayFlag = "-log-relay"

// serviceLogsSubdir is where each service's channel lives under -log-dir:
// `<log-dir>/services/<service>.log`. A subdir, so a service name can never
// collide with a namespace's `<name>.log`. Pinned to the TypeScript side
// (`SERVICE_LOGS_SUBDIR`, infra/launcher/gateway-logs) by `gateway-logs:in-sync`.
const serviceLogsSubdir = "services"

// serviceLogFdFlag is appended to a service's start command, naming the
// inherited file descriptor it hands its daemon as stdout/stderr: on argv, not
// in the environment, because the daemon would inherit an environment variable
// for life. Pinned to the start scripts' parser (`SERVICE_LOG_FD_FLAG`,
// infra/launcher/gateway-logs) by `gateway-logs:in-sync`.
const serviceLogFdFlag = "--log-fd"

// serviceLogFd is that descriptor: the first of cmd.ExtraFiles.
const serviceLogFd = 3

// A relay's first line on its stdout: it reads the sink (relayReadyLine), or
// another relay already does and it exits (relayBusyLine).
const (
	relayReadyLine = "ready"
	relayBusyLine  = "busy"
)

// relayExitNoWriter is a relay's exit code when the sink had no writer once
// its starter let go: nothing writes into it — the daemon is gone, or its
// output goes elsewhere (an older gateway's anonymous pipe).
const relayExitNoWriter = 3

// relayStartTimeout bounds the wait for a relay's first line.
const relayStartTimeout = 10 * time.Second

// serviceLogPath is the channel a service's relay writes.
func serviceLogPath(logDir, service string) string {
	return filepath.Join(logDir, serviceLogsSubdir, service+".log")
}

// logSink is a service's log channel and the named pipe its daemon writes
// into, derived from the channel's path alone — the relay is handed only that.
type logSink struct {
	// Log is the channel the relay writes (serviceLogPath).
	Log string
	// Fifo is the named pipe the daemon writes and the relay reads. Its name
	// does not end in .log, so the log audits (paths:logs-claimed) skip it.
	Fifo string
	// Lock is held (flock) by the one relay reading Fifo.
	Lock string
}

func sinkOfLog(logPath string) logSink {
	base := strings.TrimSuffix(logPath, ".log")
	return logSink{Log: logPath, Fifo: base + ".fifo", Lock: base + ".relay.lock"}
}

func serviceLogSink(logDir, service string) logSink {
	return sinkOfLog(serviceLogPath(logDir, service))
}

// ensureFifo makes the sink's named pipe, or checks that the path already is
// one: anything else there would take the daemon's output as a plain file.
func ensureFifo(path string) error {
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return err
	}
	err := syscall.Mkfifo(path, 0o600)
	if err == nil {
		return nil
	}
	if !errors.Is(err, syscall.EEXIST) {
		return fmt.Errorf("make the log sink %s: %w", path, err)
	}
	info, err := os.Lstat(path)
	if err != nil {
		return err
	}
	if info.Mode()&os.ModeNamedPipe == 0 {
		return fmt.Errorf("the log sink %s exists and is not a named pipe (%s)", path, info.Mode())
	}
	return nil
}

// sinkReader is whether the sink has a reader right now.
type sinkReader int

const (
	sinkRead     sinkReader = iota // a relay reads it
	sinkUnread                     // the pipe exists; nothing reads it
	sinkAbsent                     // no pipe at the path
)

// probeSinkReader asks the kernel whether the sink has a reader: a
// non-blocking open of a FIFO for writing fails with ENXIO when nothing has
// it open for reading. One open and close, no write.
func probeSinkReader(path string) (sinkReader, error) {
	f, err := os.OpenFile(path, os.O_WRONLY|syscall.O_NONBLOCK, 0)
	switch {
	case err == nil:
		_ = f.Close()
		return sinkRead, nil
	case errors.Is(err, syscall.ENXIO):
		return sinkUnread, nil
	case errors.Is(err, os.ErrNotExist):
		return sinkAbsent, nil
	}
	return 0, err
}

// openSinkWriter opens the sink's write end for a daemon: it needs a reader
// (errSinkUnread otherwise — a blocking open would wait for one forever).
// Opened non-blocking to ask, then switched to blocking: O_NONBLOCK belongs
// to the open file description the daemon shares (PgBouncer's stdio, and
// pg_ctl's /dev/fd/3 on macOS, which dups it), and with it a daemon's write
// to a relay that lags fails with EAGAIN — a dropped or torn line — instead
// of waiting. (Fd() does not clear it: the runtime does not poll a FIFO
// opened non-blocking.)
func openSinkWriter(path string) (*os.File, error) {
	f, err := os.OpenFile(path, os.O_WRONLY|syscall.O_NONBLOCK, 0)
	if errors.Is(err, syscall.ENXIO) {
		return nil, errSinkUnread
	}
	if err != nil {
		return nil, err
	}
	if err := syscall.SetNonblock(int(f.Fd()), false); err != nil {
		_ = f.Close()
		return nil, err
	}
	return f, nil
}

var errSinkUnread = errors.New("the log sink has no reader")

// runLogRelay copies r into a rotating writer at path, line by line, until EOF,
// and answers how many bytes it read. Whole lines are written in one Write
// each, so a rotation never splits one; a final unterminated chunk at EOF is
// written as is.
func runLogRelay(path string, r io.Reader, maxBytes int64, maxBackups int) (int64, error) {
	w := newRotatingWriter(path, maxBytes, maxBackups)
	defer w.Close()
	br := bufio.NewReaderSize(r, 64*1024)
	var n int64
	for {
		line, err := br.ReadBytes('\n')
		n += int64(len(line))
		if len(line) > 0 {
			if _, werr := w.Write(line); werr != nil {
				return n, werr
			}
		}
		if errors.Is(err, io.EOF) {
			return n, nil
		}
		if err != nil {
			return n, err
		}
	}
}

// logRelayMain is relay mode's whole process: `gateway -log-relay <path>`.
//
// It takes the sink's lock (another relay holding it: relayBusyLine, exit 0),
// opens the sink for reading AND holds a write end of its own, says
// relayReadyLine, and keeps that write end until its stdin ends — its
// starter's signal that the daemon has the sink (or never will). Holding it
// across the start is what keeps the relay from reading EOF before the daemon
// has opened the pipe. After that, EOF means no process writes into the sink:
// the relay exits — relayExitNoWriter when it never read a byte.
func logRelayMain(args []string) int {
	if len(args) != 1 {
		fmt.Fprintf(os.Stderr, "gateway %s: want exactly one path, got %q\n", logRelayFlag, args)
		return 2
	}
	sink := sinkOfLog(args[0])
	fail := func(err error) int {
		fmt.Fprintf(os.Stderr, "gateway %s %s: %v\n", logRelayFlag, sink.Log, err)
		return 1
	}
	if err := os.MkdirAll(filepath.Dir(sink.Lock), 0o755); err != nil {
		return fail(err)
	}
	lock, err := os.OpenFile(sink.Lock, os.O_CREATE|os.O_RDWR, 0o600)
	if err != nil {
		return fail(err)
	}
	// Held for the relay's life: the kernel drops it however the relay ends.
	defer lock.Close()
	if err := syscall.Flock(int(lock.Fd()), syscall.LOCK_EX|syscall.LOCK_NB); err != nil {
		if errors.Is(err, syscall.EWOULDBLOCK) {
			say(relayBusyLine)
			return 0
		}
		return fail(fmt.Errorf("lock %s: %w", sink.Lock, err))
	}
	if err := ensureFifo(sink.Fifo); err != nil {
		return fail(err)
	}
	// A non-blocking read open succeeds with no writer; ours follows at once.
	r, err := os.OpenFile(sink.Fifo, os.O_RDONLY|syscall.O_NONBLOCK, 0)
	if err != nil {
		return fail(err)
	}
	hold, err := os.OpenFile(sink.Fifo, os.O_WRONLY|syscall.O_NONBLOCK, 0)
	if err != nil {
		return fail(err)
	}
	// Reads block from here on: the runtime does not poll a FIFO opened
	// non-blocking (darwin), so a read would fail with EAGAIN. The relay
	// does nothing else, so a blocked thread costs nothing.
	if err := syscall.SetNonblock(int(r.Fd()), false); err != nil {
		return fail(err)
	}
	say(relayReadyLine)
	go func() {
		// Until the starter closes our stdin (or exits): then let go.
		_, _ = io.Copy(io.Discard, os.Stdin)
		_ = hold.Close()
	}()
	n, err := runLogRelay(sink.Log, r, maxLogBytes, maxLogBackups)
	if err != nil {
		return fail(err)
	}
	if n == 0 {
		return relayExitNoWriter
	}
	return 0
}

// say writes the relay's one line to its starter, then lets go of stdout: the
// starter (a gateway) exits long before the relay does, and a later write to
// its closed pipe would be a SIGPIPE.
func say(line string) {
	fmt.Fprintln(os.Stdout, line)
	_ = os.Stdout.Close()
}

// relayStart is a relay this gateway started that reads the sink: release
// lets it go (closes its stdin), and ended reports how it ended.
type relayStart struct {
	stdin *os.File
	ended <-chan relayEnd
}

// relayEnd is how a relay ended: its wait error and what it said on stderr
// (its own failure, bounded).
type relayEnd struct {
	err    error
	stderr string
}

// relayStderrMaxBytes bounds what is kept of a relay's stderr: it writes one
// line, when it fails.
const relayStderrMaxBytes = 4096

// release tells the relay its starter is done: it drops its own write end and
// reads until the daemon's ends.
func (r *relayStart) release() {
	if r != nil {
		_ = r.stdin.Close()
	}
}

// startLogRelay spawns a detached relay for the sink and waits for its first
// line. A relay that finds another already reading answers nil, nil. The
// relay runs in its own session so it survives the gateway; its exit is
// reaped in the background while the gateway lives (relayStart.exited).
func startLogRelay(env ChildEnv, sink logSink) (*relayStart, error) {
	self, err := os.Executable()
	if err != nil {
		return nil, fmt.Errorf("resolve own executable: %w", err)
	}
	inR, inW, err := os.Pipe()
	if err != nil {
		return nil, err
	}
	outR, outW, err := os.Pipe()
	if err != nil {
		_ = inR.Close()
		_ = inW.Close()
		return nil, err
	}
	errR, errW, err := os.Pipe()
	if err != nil {
		for _, f := range []*os.File{inR, inW, outR, outW} {
			_ = f.Close()
		}
		return nil, err
	}
	cmd := env.Command(self, logRelayFlag, sink.Log)
	cmd.Stdin = inR
	cmd.Stdout = outW
	// Its stderr outlives this gateway too: the relay writes it only when it
	// fails, at its exit. With this gateway gone that write is a SIGPIPE, so
	// such a relay ends by signal instead of code 1 — it was ending anyway,
	// and no gateway follows it.
	cmd.Stderr = errW
	cmd.SysProcAttr = &syscall.SysProcAttr{Setsid: true}
	startErr := cmd.Start()
	// The relay holds its own copies; ours would keep its stdin open past a
	// release, and its stdout and stderr readable after it exits.
	_ = inR.Close()
	_ = outW.Close()
	_ = errW.Close()
	if startErr != nil {
		_ = inW.Close()
		_ = outR.Close()
		_ = errR.Close()
		return nil, fmt.Errorf("start log relay: %w", startErr)
	}
	ended := make(chan relayEnd, 1)
	go func() {
		// Read to EOF (the relay's exit), keeping the last bytes, then reap.
		stderr := readBounded(errR, relayStderrMaxBytes)
		_ = errR.Close()
		ended <- relayEnd{err: cmd.Wait(), stderr: stderr}
	}()

	line := make(chan string, 1)
	go func() {
		defer outR.Close()
		s, _ := bufio.NewReader(outR).ReadString('\n')
		line <- strings.TrimSpace(s)
	}()
	select {
	case s := <-line:
		switch s {
		case relayReadyLine:
			return &relayStart{stdin: inW, ended: ended}, nil
		case relayBusyLine:
			_ = inW.Close()
			return nil, nil
		}
		_ = inW.Close()
		// It said nothing: it failed before reading (its exit says how).
		end := <-ended
		return nil, fmt.Errorf("log relay for %s did not start (%v): %s", sink.Log, end.err, strings.TrimSpace(end.stderr))
	case <-time.After(relayStartTimeout):
		_ = inW.Close()
		_ = cmd.Process.Kill()
		return nil, fmt.Errorf("log relay for %s said nothing within %s; killed it", sink.Log, relayStartTimeout)
	}
}

// readBounded reads r to EOF and returns its last max bytes.
func readBounded(r io.Reader, max int) string {
	var keep []byte
	buf := make([]byte, 1024)
	for {
		n, err := r.Read(buf)
		keep = append(keep, buf[:n]...)
		if len(keep) > max {
			keep = keep[len(keep)-max:]
		}
		if err != nil {
			return string(keep)
		}
	}
}

// relayExitCode is a reaped relay's exit code, or -1 when it did not exit by
// itself (a signal).
func relayExitCode(err error) int {
	if err == nil {
		return 0
	}
	var ee *exec.ExitError
	if errors.As(err, &ee) {
		return ee.ExitCode()
	}
	return -1
}
