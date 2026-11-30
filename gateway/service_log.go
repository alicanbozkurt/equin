package main

import (
	"context"
	"errors"
	"log/slog"
	"os"
)

// A service that writes its own log file.
//
// The log relay (logrelay.go) is a third process between a daemon and its log:
// if it dies, the daemon keeps writing into a pipe nobody reads, and its log is
// gone until the daemon restarts — which for Postgres can be weeks. On
// 2026-11-17 22:04 both relays died while the cluster and PgBouncer lived on;
// Postgres's channel stayed empty for 13 days.
//
// So a daemon that can write a file itself does (Postgres, through its logging
// collector — a child of the postmaster, restarted by it): it appends to its
// channel, serviceLogPath(logDir, name), and nothing between it and the file
// can die. The bound stays the gateway's: the watchdog, on each healthy check,
// finds the file past maxLogBytes, shifts it into the same backups the
// rotatingWriter keeps (shiftLogBackups), and runs the service's start command
// with serviceReopenLogFlag, which makes the daemon open a fresh file at the
// path. Nothing here depends on which gateway started the daemon: the path is
// the contract, so a re-adopted daemon keeps logging and keeps being rotated.
//
// A channel the relay writes never grows past maxLogBytes (its writer rotates
// before a write that would cross it), so this rotation leaves it alone.
//
// The check rides the watchdog's existing tick (one stat per interval): the
// daemon's writes give the gateway no signal of their own.

// serviceReopenLogFlag is appended to a service's start command to ask it to
// make its daemon reopen its log file, which the gateway has just moved to
// <path>.1. Pinned to the start scripts' parser (`SERVICE_REOPEN_LOG_FLAG`,
// infra/launcher/gateway-logs) by `gateway-logs:in-sync`.
const serviceReopenLogFlag = "--reopen-log"

// rotateServiceLog rotates a service's own log file once it is past the
// channel bound. Called under the service's opMu, with the service running.
func (sup *Supervisor) rotateServiceLog(ctx context.Context, svc *Service) {
	if sup.logDir == "" {
		return
	}
	name := svc.config.Name
	path := serviceLogPath(sup.logDir, name)
	info, err := os.Stat(path)
	if err != nil {
		if !errors.Is(err, os.ErrNotExist) {
			slog.Error("supervisor: cannot read the size of a service's log", "name", name, "path", path, "err", err)
		}
		return
	}
	if info.Size() <= maxLogBytes {
		return
	}
	shiftLogBackups(path, maxLogBackups)
	out, err := sup.runServiceCommand(ctx, svc.config, []string{serviceReopenLogFlag}, nil)
	if err != nil {
		if ctx.Err() != nil {
			return
		}
		// The daemon still writes the file now at <path>.1, which later
		// rotations shift further back and never bound.
		slog.Error("supervisor: rotated a service's log, but the service did not reopen it; it keeps writing the rotated file", "name", name, "path", path, "err", err)
		return
	}
	slog.Info("supervisor: rotated a service's log", "name", name, "path", path, "size", info.Size(), "output", out)
}
