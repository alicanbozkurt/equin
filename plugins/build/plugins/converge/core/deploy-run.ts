import { z } from "zod";

/**
 * What main's convergence run did about the embedded cluster's PostgreSQL
 * major, after its gateway follow: `./equin db upgrade --unattended`, run from
 * the slot main now serves (so the major it upgrades to is the one the code
 * main serves declares — never the run's own, which is the previous deploy's).
 *
 * - `current` — the cluster is on the major main declares (or there is none yet).
 * - `upgraded` — this run moved it (a window ran and committed), or finished
 *   what an interrupted or partly failed one left.
 * - `blocked` — an upgrade is due and must not run on its own (a failure mark,
 *   too little disk, a tool missing, a gap above one major): someone has to act.
 * - `failed` — the window (or its pre-check) failed: rolled back, or down when
 *   `stillServing` is false. A `pg-major-upgrade-failed` report was filed.
 * - `not-run` — this run did not ask (the gateway is restarting onto main's,
 *   so the holds it takes through the gateway would fail): the restarted
 *   gateway's own convergence run does.
 */
export const DeployRunDatabaseSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("current"), line: z.string() }),
  z.strictObject({ kind: z.literal("upgraded"), line: z.string() }),
  z.strictObject({ kind: z.literal("blocked"), line: z.string() }),
  z.strictObject({
    kind: z.literal("failed"),
    stillServing: z.boolean(),
    line: z.string(),
  }),
  z.strictObject({ kind: z.literal("not-run"), line: z.string() }),
]);
export type DeployRunDatabase = z.infer<typeof DeployRunDatabaseSchema>;

/**
 * What one convergence run (`./equin build --converge`) did, as the run itself
 * records it: `deploy-run.json` in the namespace's data dir
 * (`worktreeArtifacts.deployRun`), written under the deploy lock — once when
 * the run holds the lock, once when it ends.
 *
 * Why a record and not the ledger: the ledger (`build_runs`) and the served
 * dist say what was BUILT; they cannot say that a run decided, ran its gateway
 * follow and ended — nor that it died before any of that. Something waiting
 * for main to serve a commit (`./equin await main-deploy`) needs exactly
 * that, from outside main's backend, with no polling: the record changes
 * twice per run (a file event), and the deploy lock says whether a run holds
 * it now. A record with no end whose lock is free is a run that died (a
 * SIGKILL runs no handler): the kernel dropped the lock, nothing wrote the end.
 *
 * One file, overwritten by each run — the newest run is the only one a waiter
 * asks about; the deploy log keeps the history.
 */
export const DeployRunRecordSchema = z.strictObject({
  v: z.literal(1),
  /** The run's process. */
  pid: z.number().int(),
  /** ISO time the run took the deploy lock. */
  startedAt: z.string(),
  /**
   * The commit the run converged toward: `refs/heads/main` (the checkout's
   * HEAD elsewhere) as its LAST decision read it — a run decides again after
   * each build, so a commit that lands mid-run can still be this run's.
   * `null` until the first decision, and when git named none.
   */
  head: z.string().nullable(),
  /** `null` while the run goes — and forever, if it died. */
  ended: z
    .strictObject({
      at: z.string(),
      /** The run's exit status; a non-zero one is filed by the gateway as `main-deploy-failed`. */
      exitCode: z.number().int(),
      /** What the run threw, when it threw (then `exitCode` is 1). */
      error: z.string().nullable(),
      /** What its builds came to — `null` when the build loop threw. */
      builds: z
        .discriminatedUnion("kind", [
          /**
           * The last decision built nothing: `main` is the decision's kind for
           * the checkout's own app (`AutoBuildDecision` but `build`, or
           * `auto-build-off`), `line` the sentence the run logged.
           */
          z.strictObject({
            kind: z.literal("settled"),
            main: z.enum([
              "converged",
              "unknown",
              "failed",
              "built",
              "retries-spent",
              "auto-build-off",
            ]),
            line: z.string(),
          }),
          /**
           * The run stopped with a build still wanted — a live build held the
           * slot, a no-verdict build is left to the next trigger, or the
           * ledger did not exist yet. The NEXT run decides it.
           */
          z.strictObject({ kind: z.literal("unsettled"), line: z.string() }),
        ])
        .nullable(),
      /**
       * Main's gateway follow (`followMainGateway`) — its outcome kind and the
       * line the run logged; `null` off main, or when the builds threw first.
       */
      gateway: z
        .strictObject({
          kind: z.enum([
            "not-applicable",
            "current",
            "already-attempted",
            "restarted",
            "switching",
            "refused",
            "failed",
          ]),
          line: z.string(),
        })
        .nullable(),
      /**
       * The database major-upgrade step (`DeployRunDatabaseSchema`): `null`
       * off main, or when the builds or the follow threw first; absent from a
       * record whose run's code predates the step.
       */
      database: DeployRunDatabaseSchema.nullable().optional(),
    })
    .nullable(),
});
export type DeployRunRecord = z.infer<typeof DeployRunRecordSchema>;
export type DeployRunEnd = NonNullable<DeployRunRecord["ended"]>;

/**
 * The reports a failed deploy of main files, by the step that failed: a closed
 * list (each kind is filed by a different plugin, so it is data here rather
 * than a slot). Read by `./equin await main-deploy` (which report to look for)
 * and by whatever reacts to a failed deploy (the update conversation's
 * wake-up, `upstream`).
 */
export const MAIN_DEPLOY_FAILURE_REPORTS = {
  /** The convergence run itself failed: could not decide or start, or died. */
  converge: "main-deploy-failed",
  /** Main's build of the commit failed (a verdict on the code). */
  build: "build-failed",
  /** The gateway follow failed or was refused. */
  gateway: "gateway-restart-failed",
  /** The embedded cluster's PostgreSQL major upgrade failed (`database/embedded/major-upgrade`). */
  database: "pg-major-upgrade-failed",
} as const;
export type MainDeployStep = keyof typeof MAIN_DEPLOY_FAILURE_REPORTS;

/**
 * Where a commit stands in main's deploy, as `./equin await main-deploy`
 * answers it. `waiting` and `running` are not verdicts: the wait goes on.
 */
export type MainDeployState =
  /** The commit is not on `main` yet (the push has not landed). */
  | { kind: "not-landed" }
  /** A convergence run holds the deploy lock. */
  | { kind: "running" }
  /** On main, but no run that covers it has ended yet. */
  | { kind: "waiting"; why: string }
  /** Main serves a build holding the commit, and the run that deployed it ended cleanly. */
  | { kind: "ok"; served: string; line: string }
  | {
      kind: "failed";
      step: MainDeployStep | "deploy";
      /** The report kind the step files (`null`: the step files none). */
      report: string | null;
      line: string;
    }
  /** Main will not deploy it on its own: someone has to act (auto-build off, …). */
  | { kind: "blocked"; why: string };

/** The readings a state is decided from — all taken by the caller. */
export interface MainDeployReadings {
  /** The commit is an ancestor of (or is) `refs/heads/main`. */
  landed: boolean;
  /**
   * The newest run's record, read BEFORE `lockHeld` (so a record with no end
   * and a free lock is a dead run, never a run that started in between);
   * `absent` when no run ever wrote one — main's convergence code predates the
   * record (the first deploy of an update that brings it).
   */
  record: { kind: "present"; record: DeployRunRecord } | { kind: "absent" };
  /** A run holds the deploy lock right now. */
  lockHeld: boolean;
  /** The record's run was converging toward a commit that holds ours. */
  headHolds: boolean;
  /** The commit main's served dist names, when it names one, and whether it holds ours. */
  served: { commit: string; holds: boolean } | null;
}

/**
 * Where the commit stands, from one set of readings. Pure, so the precedence
 * is pinned by tests: not landed → a run going → main serving it → the run
 * that covered it, step by step.
 */
export function mainDeployState(r: MainDeployReadings): MainDeployState {
  if (!r.landed) return { kind: "not-landed" };
  if (r.lockHeld) return { kind: "running" };
  const servedLine =
    r.served === null
      ? "main's dist names no commit"
      : `main serves ${r.served.commit.slice(0, 9)}`;
  if (r.record.kind === "absent") {
    // Main's convergence code writes no record yet: only the served dist can
    // speak, and it can only say yes. A failure looks like waiting.
    return r.served?.holds === true
      ? { kind: "ok", served: r.served.commit, line: servedLine }
      : {
          kind: "waiting",
          why: `${servedLine}, and main's convergence run keeps no deploy record yet (its code predates it), so only a deploy that succeeded can be seen — read main's deploy log for a failure`,
        };
  }
  const { record } = r.record;
  if (record.ended === null) {
    // Lock free and no end written: the run died.
    return r.headHolds || record.head === null
      ? {
          kind: "failed",
          step: "converge",
          report: MAIN_DEPLOY_FAILURE_REPORTS.converge,
          line: `main's convergence run (pid ${record.pid}, started ${record.startedAt}) died without recording its end`,
        }
      : {
          kind: "waiting",
          why: `${servedLine}; the last convergence run died before reaching this commit — the next trigger runs again`,
        };
  }
  if (!r.headHolds) {
    return {
      kind: "waiting",
      why: `${servedLine}; the last convergence run (ended ${record.ended.at}) converged toward ${record.head?.slice(0, 9) ?? "no commit"}, before this one — the run for it has not started yet`,
    };
  }
  return endedState(record.ended, r.served, servedLine);
}

function endedState(
  ended: DeployRunEnd,
  served: MainDeployReadings["served"],
  servedLine: string,
): MainDeployState {
  if (ended.exitCode !== 0 || ended.error !== null)
    return {
      kind: "failed",
      step: "converge",
      report: MAIN_DEPLOY_FAILURE_REPORTS.converge,
      line:
        `main's convergence run exited ${ended.exitCode}` +
        (ended.error === null ? "" : `: ${ended.error}`) +
        (ended.builds === null ? "" : ` — ${ended.builds.line}`),
    };
  if (ended.gateway !== null) {
    const g = ended.gateway;
    if (g.kind === "failed" || g.kind === "refused")
      return {
        kind: "failed",
        step: "gateway",
        report: MAIN_DEPLOY_FAILURE_REPORTS.gateway,
        line: `gateway: ${g.line}`,
      };
  }
  // The cluster's major. A step that FAILED this run (a window, or its
  // pre-check, ran and failed) is this deploy's failure even while main serves
  // the commit. A BLOCKED upgrade is standing state, reported once when it
  // began: every later run says blocked again, so it does not override a
  // served commit — an unrelated push would otherwise answer blocked for as
  // long as the block stands — and is named on the ok line instead.
  const database = ended.database ?? null;
  if (database?.kind === "failed")
    return {
      kind: "failed",
      step: "database",
      report: MAIN_DEPLOY_FAILURE_REPORTS.database,
      line: `database: ${database.line}`,
    };
  // The builds' verdict, unless main serves the commit anyway (a later
  // commit's build failed after this one was served).
  if (served?.holds === true) {
    if (database?.kind === "not-run")
      return {
        kind: "waiting",
        why: `database: ${database.line} — the next convergence run asks`,
      };
    return {
      kind: "ok",
      served: served.commit,
      line:
        database === null
          ? servedLine
          : `${servedLine} — database: ${database.line}`,
    };
  }
  if (database?.kind === "blocked")
    return { kind: "blocked", why: `database: ${database.line}` };
  const builds = ended.builds;
  if (builds === null)
    throw new Error(
      "[deploy-run] a run that exited 0 with no error recorded no builds",
    );
  if (builds.kind === "unsettled")
    return {
      kind: "waiting",
      why: `${builds.line} — the next convergence run decides it`,
    };
  switch (builds.main) {
    case "failed":
      return {
        kind: "failed",
        step: "build",
        report: MAIN_DEPLOY_FAILURE_REPORTS.build,
        line: builds.line,
      };
    case "retries-spent":
      // The run that spends the last retry exits non-zero (handled above); a
      // later run only restates it.
      return {
        kind: "failed",
        step: "build",
        report: MAIN_DEPLOY_FAILURE_REPORTS.converge,
        line: builds.line,
      };
    case "built":
      return {
        kind: "failed",
        step: "deploy",
        report: null,
        line: builds.line,
      };
    case "auto-build-off":
    case "unknown":
      return { kind: "blocked", why: builds.line };
    case "converged":
      // "Converged" is the served dist naming the head, which holds the
      // commit: the served read disagreeing means it moved since (a later
      // deploy) — read again rather than invent a verdict.
      return {
        kind: "waiting",
        why: `the run said "${builds.line}", but ${servedLine} — reading again`,
      };
  }
}
