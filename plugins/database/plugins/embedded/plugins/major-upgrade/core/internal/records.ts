import { z } from "zod";
import { wholeList } from "@plugins/packages/plugins/list-bound/core";

/** The backends a window held: one name per running worktree on this machine. */
const backendNames = () =>
  wholeList(z.string(), {
    reason:
      "the backends one window held on this machine — the running worktrees, a few dozen at most; recorded whole so every one is restarted",
  });

/**
 * The steps of an upgrade, in the order they run. `reverted` is not a step of
 * the window: it is the failure mark `--revert` writes, so the revert is not
 * undone by the next automatic run.
 */
export const UPGRADE_STEPS = [
  "prepare",
  "check",
  "hold-backends",
  "hold-services",
  "stop",
  "copy",
  "pg-upgrade",
  "install",
  "commit",
  "start",
  "fixups",
  "restart-backends",
  "analyze",
] as const;
export type UpgradeStep = (typeof UPGRADE_STEPS)[number];

/** The step at which the new cluster becomes the live one: the pointer swap. */
export const COMMIT_STEP: UpgradeStep = "commit";

/** Whether `step` runs before the pointer names the new cluster. */
export function isBeforeCommit(step: UpgradeStep): boolean {
  return UPGRADE_STEPS.indexOf(step) < UPGRADE_STEPS.indexOf(COMMIT_STEP);
}

const StepSchema = z.enum(UPGRADE_STEPS);

/**
 * `postgres/upgrade-failed.json`: an upgrade failed (and the cluster stayed on
 * its major), or was reverted. While it stands the plan answers `blocked`, so
 * nothing retries on its own; `./equin db upgrade --retry` removes it.
 */
export const FailureMarkSchema = z.object({
  from: z.number().int(),
  to: z.number().int(),
  step: z.union([StepSchema, z.literal("reverted")]),
  error: z.string(),
  at: z.string(),
});
export type FailureMark = z.infer<typeof FailureMarkSchema>;

/**
 * `postgres/upgrade-blocked.json`: an upgrade is due and the plan refuses to
 * run it on its own for a reason no failure mark records (too little disk, a
 * tool missing, a gap above one major, a cluster newer than main). Written by
 * the unattended run (main's convergence, a release host's boot) when it finds
 * the plan blocked — the report is filed when `why` is new, so a standing block
 * is reported once, not at every convergence — and removed once the plan no
 * longer says so. The health row reads it.
 */
export const UpgradeBlockedSchema = z.object({
  from: z.number().int(),
  to: z.number().int(),
  why: z.string(),
  at: z.string(),
});
export type UpgradeBlocked = z.infer<typeof UpgradeBlockedSchema>;

/**
 * `postgres/upgrade-status.json`: where the last upgrade stands. Written by the
 * upgrader only, under its lock.
 *
 * - `upgrading` — a window is open (or was, when its holder died: the next run
 *   finds it with the upgrade lock free and recovers, see `recoveryFor`).
 *   `heldBackends` is what to restart; `attempt` counts interrupted windows.
 * - `committed` — the pointer names the new cluster and it has started.
 *   `oldDir` is kept until `oldDirDeleteAfter` (then deleted by the retention
 *   job; `--revert` needs it until then). `pendingRestart` and a `failed`
 *   `fixups` are work the next run finishes.
 * - `failed` — the window rolled back; the failure mark says why.
 * - `reverted` — `--revert` put the pointer back on the old cluster.
 */
export const UpgradeStatusSchema = z.discriminatedUnion("state", [
  z.object({
    state: z.literal("upgrading"),
    from: z.number().int(),
    to: z.number().int(),
    step: StepSchema,
    startedAt: z.string(),
    pid: z.number().int(),
    attempt: z.number().int(),
    heldBackends: backendNames(),
    estimateSeconds: z.number(),
  }),
  z.object({
    state: z.literal("committed"),
    from: z.number().int(),
    to: z.number().int(),
    at: z.string(),
    windowMs: z.number().nullable(),
    oldDir: z.string(),
    oldDirDeleteAfter: z.string(),
    oldDirDeletedAt: z.string().nullable(),
    analyze: z.enum(["pending", "running", "done", "failed"]),
    /** The fixups' outcome: `failed` is rerun by the next `./equin db upgrade`, on the live cluster. */
    fixups: z.enum(["done", "failed"]),
    /** Backends the window held and has not restarted yet: the next run restarts them. */
    pendingRestart: backendNames(),
  }),
  z.object({
    state: z.literal("failed"),
    from: z.number().int(),
    to: z.number().int(),
    step: StepSchema,
    at: z.string(),
  }),
  z.object({
    state: z.literal("reverted"),
    from: z.number().int(),
    to: z.number().int(),
    at: z.string(),
    /** The new cluster's dir, moved aside (`data-pg<to>.reverted-<epoch ms>`); the retention job deletes it after 30 days. */
    setAside: z.string(),
  }),
]);
export type UpgradeStatus = z.infer<typeof UpgradeStatusSchema>;

/** How long the old cluster's data dir is kept after a commit (the revert window). */
export const OLD_DIR_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;

/** An interrupted window is retried once; a second interruption is a failure. */
export const MAX_WINDOW_ATTEMPTS = 2;

/**
 * What to do about a window found open with its holder gone (a crash or a
 * reboot inside it). Pure:
 *
 * - the pointer names the NEW cluster → the commit happened: `finish` (start
 *   it, rerun the idempotent fixups, restart the backends) — nothing to undo;
 * - the pointer still names the OLD cluster → `retry` once (after cleaning up
 *   what the window left), or `fail` when this was already the retry.
 */
export type Recovery =
  | { kind: "finish" }
  | { kind: "retry"; attempt: number }
  | { kind: "fail"; why: string };

export function recoveryFor(
  status: UpgradeStatus & { state: "upgrading" },
  pointerMajor: number,
): Recovery {
  if (pointerMajor === status.to) return { kind: "finish" };
  if (pointerMajor !== status.from) {
    return {
      kind: "fail",
      why: `the interrupted ${status.from} → ${status.to} upgrade left the pointer on PostgreSQL ${pointerMajor}, neither side of it`,
    };
  }
  if (status.attempt >= MAX_WINDOW_ATTEMPTS) {
    return {
      kind: "fail",
      why: `the ${status.from} → ${status.to} upgrade window was interrupted ${status.attempt} times (last at step "${status.step}")`,
    };
  }
  return { kind: "retry", attempt: status.attempt + 1 };
}
