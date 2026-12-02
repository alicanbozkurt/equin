import type { CliAction } from "@plugins/framework/plugins/cli/core";
import { gatewayPortSync } from "@plugins/infra/plugins/launcher/plugins/gateway-port/data-dirs";
import { cliExecContext } from "@plugins/infra/plugins/jobs/plugins/supervised-job/cli";
import { fileReportFromProcess } from "@plugins/reports/plugins/outbox/plugins/file/core";
import {
  PG_DIR,
  PG_PORT,
  PG_SOCKET_DIR,
  PG_USER,
} from "@plugins/database/plugins/embedded/server";
import {
  describeDowntime,
  pgMajorUpgradeFailedReport,
  type UpgradePlan,
} from "@plugins/database/plugins/embedded/plugins/major-upgrade/core";
import { writeFile } from "node:fs/promises";
import { DeployRunDatabaseSchema } from "@plugins/build/plugins/converge/core";
import {
  checkUpgrade,
  declaredFixups,
  gatewayControl,
  readStatus,
  resolveDeclaredSides,
  retryUpgrade,
  revertUpgrade,
  runUnattended,
  runUpgrade,
  upgradePaths,
  type UpgradeOptions,
  type UpgradeOutcome,
} from "@plugins/database/plugins/embedded/plugins/major-upgrade/machine";

interface Flags {
  check?: boolean;
  retry?: boolean;
  revert?: boolean;
  unattended?: boolean;
  result?: string;
}

/**
 * `./equin db upgrade`: move this machine's embedded cluster to the
 * PostgreSQL major main declares (`database/embedded/major-upgrade`). Without
 * a flag it runs the upgrade NOW — equin is offline for the window it prints
 * first — so it is for a deliberate run, and for the trigger that calls it.
 */
const run: CliAction<[], Flags> = async (flags) => {
  const chosen = [
    flags.check,
    flags.retry,
    flags.revert,
    flags.unattended,
  ].filter(Boolean).length;
  if (chosen > 1)
    throw new Error(
      "--check, --retry, --revert and --unattended are exclusive",
    );
  if ((flags.result !== undefined) !== (flags.unattended === true))
    throw new Error("--result <path> goes with --unattended, and only with it");
  const exec = cliExecContext();
  const opts: UpgradeOptions = {
    host: {
      pgDir: PG_DIR,
      socketDir: PG_SOCKET_DIR,
      port: PG_PORT,
      user: PG_USER,
      control: gatewayControl(gatewayPortSync()),
      fixups: await declaredFixups(),
      say: (line) => console.log(`pg upgrade: ${line}`),
      fileReport: async (report) => {
        const filed = await fileReportFromProcess(
          pgMajorUpgradeFailedReport(report),
        );
        if (filed.outcome !== "written") {
          console.error(
            `pg upgrade: the failure report was not filed (${filed.outcome})`,
          );
        }
      },
    },
    resolveSides: (from) => resolveDeclaredSides(from, exec),
  };

  if (flags.unattended === true) {
    // What main's convergence run asks after its gateway follow: finish an
    // earlier window's work, run a due upgrade, report a blocked one once.
    // The verdict goes to --result (the run's deploy record); the lines to
    // stdout (the run's deploy log).
    const outcome = await runUnattended(opts);
    console.log(`pg upgrade: ${outcome.kind} — ${outcome.line}`);
    await writeFile(
      flags.result!,
      `${JSON.stringify(DeployRunDatabaseSchema.parse(outcome))}\n`,
    );
    return;
  }

  if (flags.check === true) {
    const outcome = await checkUpgrade(opts);
    printPlan(outcome.planned.plan);
    if (outcome.kind === "passed") {
      console.log(
        "pg upgrade: live pre-check passed — pg_upgrade --check found the clusters compatible.",
      );
    } else if (outcome.kind === "failed") {
      console.error(`pg upgrade: live pre-check FAILED: ${outcome.error}`);
      if (outcome.outputTail) console.error(outcome.outputTail);
      process.exitCode = 1;
    } else if (outcome.kind === "blocked") {
      process.exitCode = 1;
    }
    return;
  }

  if (flags.revert === true) {
    const outcome = await revertUpgrade(opts);
    if (outcome.kind === "refused")
      throw new Error(`not reverting: ${outcome.why}`);
    console.log(
      `pg upgrade: reverted to PostgreSQL ${outcome.from}. Every write made on PostgreSQL ${outcome.to} since the upgrade is lost. ` +
        "It will not upgrade again on its own: `./equin db upgrade --retry` does.",
    );
    return;
  }

  const outcome =
    flags.retry === true ? await retryUpgrade(opts) : await runUpgrade(opts);
  await report(outcome, opts);
};

function printPlan(plan: UpgradePlan): void {
  switch (plan.kind) {
    case "current":
      console.log(
        plan.major === null
          ? "pg upgrade: no cluster yet — the cluster's start creates one of the declared major."
          : `pg upgrade: the cluster is on PostgreSQL ${plan.major}, the major main declares. Nothing to do.`,
      );
      return;
    case "blocked":
      console.error(
        `pg upgrade: PostgreSQL ${plan.from} → ${plan.to} is BLOCKED: ${plan.why}`,
      );
      return;
    case "upgrade":
      console.log(
        `pg upgrade: PostgreSQL ${plan.from} → ${plan.to} is due: ${plan.databases} databases, ` +
          `${plan.mode === "clone" ? "copy-on-write clone" : "full byte copy"} of the data dir, ${plan.jobs} jobs. ` +
          `equin would be offline ${describeDowntime(plan.estimateSeconds)} (estimate: ${plan.estimateSeconds} s).`,
      );
      return;
  }
}

async function report(
  outcome: UpgradeOutcome,
  opts: UpgradeOptions,
): Promise<void> {
  switch (outcome.kind) {
    case "current":
      printPlan({ kind: "current", major: outcome.major });
      return;
    case "blocked":
      printPlan(outcome);
      process.exitCode = 1;
      return;
    case "failed":
      throw new Error(
        `PostgreSQL ${outcome.from} → ${outcome.to} failed at "${outcome.step}": ${outcome.error}\n` +
          (!outcome.stillServing
            ? `The cluster could not be started again: equin is DOWN. The pointer names PostgreSQL ${outcome.onMajor}'s data dir; PostgreSQL ${outcome.from}'s was never modified.`
            : outcome.onMajor === outcome.from
              ? `The cluster is back on PostgreSQL ${outcome.from}, running. A pg-major-upgrade-failed report was filed; fix the cause, then ./equin db upgrade --retry.`
              : `The rollback could not complete: the cluster runs on PostgreSQL ${outcome.onMajor}. A pg-major-upgrade-failed report was filed.`),
      );
    case "upgraded": {
      if (outcome.fixupError !== null) {
        console.error(
          `pg upgrade: a fixup failed after the new cluster started (reported; the next \`./equin db upgrade\` reruns it): ${outcome.fixupError}`,
        );
        process.exitCode = 1;
      }
      const status = await readStatus(upgradePaths(opts.host.pgDir));
      console.log(
        `pg upgrade: equin is back on PostgreSQL ${outcome.to}. Main's backend updates the planner statistics now (major-upgrade.analyze; the app works meanwhile, with coarser plans until it ends).`,
      );
      if (status?.state === "committed")
        console.log(
          `pg upgrade: PostgreSQL ${outcome.from}'s data dir is kept until ${status.oldDirDeleteAfter} (\`./equin db upgrade --revert\` until then; it loses every write since).`,
        );
      return;
    }
  }
}

export default run;
