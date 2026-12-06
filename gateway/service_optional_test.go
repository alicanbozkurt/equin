package main

import (
	"context"
	"path/filepath"
	"testing"
	"time"
)

// An optional service (the scratch Postgres cluster) that fails to start at
// boot leaves the gateway serving: StartAll returns nil (the optional start
// runs in the background), the service is left crashed with its reason, the
// optional services after it still start, and the failure is filed as a
// service-down report — while a required one still fails the boot.
func TestOptionalServiceFailingToStartIsFiledNotFatal(t *testing.T) {
	broken := newTestService("scratch",
		[]string{"/bin/sh", "-c", "echo scratch-would-not-start >&2; exit 1"},
		UnixProbe{Path: filepath.Join(t.TempDir(), "never.sock")},
	)
	broken.config.Optional = true
	after := newTestService("after", []string{"/bin/sh", "-c", "exit 0"}, &scriptedProbe{})
	after.config.Optional = true
	outbox := t.TempDir()
	sup := &Supervisor{services: []*Service{broken, after}, env: testChildEnv(t), logDir: t.TempDir(), outboxDir: outbox}
	t.Cleanup(sup.relays.Wait)
	ctx, cancel := context.WithCancel(context.Background())
	t.Cleanup(func() { cancel(); sup.StopAll() })

	if err := sup.StartAll(ctx); err != nil {
		t.Fatalf("StartAll failed on an optional service: %v", err)
	}
	<-sup.optionalDone
	if snap := sup.Get("scratch"); snap.State != "crashed" {
		t.Fatalf("optional service state = %q, want crashed", snap.State)
	}
	if snap := sup.Get("after"); snap.State != "running" {
		t.Fatalf("service after the optional one = %q, want running", snap.State)
	}
	entry := awaitServiceReport(t, outbox)
	if entry.Data.Service != "scratch" || entry.Data.Outcome != outcomeCrashed {
		t.Fatalf("report = %+v", entry.Data)
	}
}

func TestRequiredServiceFailingToStartStillFailsTheBoot(t *testing.T) {
	broken := newTestService("postgres",
		[]string{"/bin/sh", "-c", "exit 1"},
		UnixProbe{Path: filepath.Join(t.TempDir(), "never.sock")},
	)
	sup := &Supervisor{services: []*Service{broken}, env: testChildEnv(t), logDir: t.TempDir(), outboxDir: t.TempDir()}
	t.Cleanup(sup.relays.Wait)
	if err := sup.StartAll(context.Background()); err == nil {
		t.Fatal("StartAll should fail when a required service does not start")
	}
}

// A slow optional start does not hold StartAll: the gateway listens once the
// required services are up.
func TestOptionalServiceStartsInTheBackground(t *testing.T) {
	required := newTestService("postgres", []string{"/bin/sh", "-c", "exit 0"}, &scriptedProbe{})
	slow := newTestService("scratch", []string{"/bin/sh", "-c", "sleep 3"}, &scriptedProbe{})
	slow.config.Optional = true
	sup := &Supervisor{services: []*Service{required, slow}, env: testChildEnv(t), logDir: t.TempDir(), outboxDir: t.TempDir()}
	t.Cleanup(sup.relays.Wait)
	ctx, cancel := context.WithCancel(context.Background())
	t.Cleanup(func() { cancel(); sup.StopAll() })

	start := time.Now()
	if err := sup.StartAll(ctx); err != nil {
		t.Fatal(err)
	}
	if elapsed := time.Since(start); elapsed > 2*time.Second {
		t.Fatalf("StartAll waited %s on an optional service", elapsed)
	}
	if snap := sup.Get("postgres"); snap.State != "running" {
		t.Fatalf("required service = %q, want running", snap.State)
	}
	<-sup.optionalDone
	if snap := sup.Get("scratch"); snap.State != "running" {
		t.Fatalf("optional service = %q, want running", snap.State)
	}
}
