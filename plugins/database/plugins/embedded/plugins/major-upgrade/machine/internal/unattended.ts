import { describeDowntime } from "../../core";
import {
  clearBlocked,
  readBlocked,
  readStatus,
  upgradePaths,
  writeBlocked,
} from "./files";
import {
  planUpgrade,
  runUpgrade,
  type PlannedUpgrade,
  type UpgradeOptions,
} from "./upgrade";

/**
 * What an unattended run did, in one line each: what main's convergence run
 * records in its deploy record, and what a release host's boot logs.
 */
export type UnattendedOutcome =
  | { kind: "current"; line: string }
  | { kind: "upgraded"; line: string }
  | { kind: "blocked"; line: string }
  | { kind: "failed"; stillServing: boolean; line: string };

/**
 * The major upgrade as a trigger runs it, with nobody at the terminal: main's
 * convergence run (`./equin db upgrade --unattended`) and a release host's
 * boot.
 *
 * - Work an earlier window left (an interrupted window, fixups to rerun,
 *   backends to restart) and a due upgrade both go to `runUpgrade`, which
 *   finishes the first and pre-checks, then runs, the second.
 * - A plan that is `blocked` runs nothing. Unless a failure mark is why (its
 *   report was filed when it was written), the block is reported — once per
 *   reason: the reason is kept in `postgres/upgrade-blocked.json`, and only a
 *   reason it does not already hold is filed, so a block standing for weeks is
 *   one report, not one per convergence. The health row reads the same file.
 * - Nothing due: the blocked record, if any, is removed.
 *
 * The statistics pass (`analyzeAfterUpgrade`) is not run here: the status
 * says `analyze: "pending"`, and main's backend runs it when it boots on the
 * new cluster (`major-upgrade.analyze`).
 */
export async function runUnattended(
  opts: UpgradeOptions,
): Promise<UnattendedOutcome> {
  const paths = upgradePaths(opts.host.pgDir);
  const status = await readStatus(paths);
  const leftover =
    status?.state === "upgrading" ||
    (status?.state === "committed" &&
      (status.fixups === "failed" || status.pendingRestart.length > 0));
  const planned = await planUpgrade(opts);
  const plan = planned.plan;
  if (!leftover && plan.kind === "current") {
    await clearBlocked(paths);
    return {
      kind: "current",
      line:
        plan.major === null
          ? "no cluster yet"
          : `the cluster is on PostgreSQL ${plan.major}, the major declared`,
    };
  }
  if (!leftover && plan.kind === "blocked") {
    await reportBlockedOnce(opts, planned);
    return {
      kind: "blocked",
      line: `PostgreSQL ${plan.from} → ${plan.to} is blocked: ${plan.why}`,
    };
  }
  await clearBlocked(paths);
  if (plan.kind === "upgrade") {
    opts.host.say(
      `PostgreSQL ${plan.from} → ${plan.to} is due: equin goes offline ${describeDowntime(plan.estimateSeconds)}`,
    );
  }
  const outcome = await runUpgrade(opts);
  switch (outcome.kind) {
    case "current":
      return {
        kind: leftover ? "upgraded" : "current",
        line: leftover
          ? `finished an earlier window's work; the cluster is on PostgreSQL ${outcome.major ?? "?"}`
          : `the cluster is on PostgreSQL ${outcome.major ?? "?"}, the major declared`,
      };
    case "blocked":
      // The plan turned blocked between the read above and the run's own.
      await reportBlockedOnce(opts, await planUpgrade(opts));
      return {
        kind: "blocked",
        line: `PostgreSQL ${outcome.from} → ${outcome.to} is blocked: ${outcome.why}`,
      };
    case "failed":
      return {
        kind: "failed",
        stillServing: outcome.stillServing,
        line:
          `PostgreSQL ${outcome.from} → ${outcome.to} failed at "${outcome.step}": ${outcome.error.split("\n", 1)[0]} — ` +
          (outcome.stillServing
            ? `the cluster runs on PostgreSQL ${outcome.onMajor}`
            : "the cluster is DOWN"),
      };
    case "upgraded":
      return outcome.fixupError === null
        ? {
            kind: "upgraded",
            line: `upgraded PostgreSQL ${outcome.from} → ${outcome.to} (window ${Math.round(outcome.windowMs / 1000)} s)`,
          }
        : {
            // On the new major and serving; the fixup's report is filed and
            // the next run reruns it.
            kind: "failed",
            stillServing: true,
            line: `upgraded PostgreSQL ${outcome.from} → ${outcome.to}, but a fixup failed: ${outcome.fixupError}`,
          };
  }
}

/** File a blocked plan's report when its reason is new (see `runUnattended`). */
async function reportBlockedOnce(
  opts: UpgradeOptions,
  planned: PlannedUpgrade,
): Promise<void> {
  const plan = planned.plan;
  if (plan.kind !== "blocked") return;
  const paths = upgradePaths(opts.host.pgDir);
  // A failure mark's report was filed with the mark.
  if (planned.facts?.failureMark != null) {
    await clearBlocked(paths);
    return;
  }
  const known = await readBlocked(paths);
  if (
    known !== null &&
    known.from === plan.from &&
    known.to === plan.to &&
    known.why === plan.why
  )
    return;
  const at = new Date().toISOString();
  await opts.host.fileReport({
    from: plan.from,
    to: plan.to,
    step: "blocked",
    error: plan.why,
    outputTail: "",
    stillServing: true,
    onMajor: plan.from,
    at,
  });
  await writeBlocked(paths, {
    from: plan.from,
    to: plan.to,
    why: plan.why,
    at,
  });
}
