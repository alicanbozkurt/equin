import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@plugins/database/server";
import { defineJob } from "@plugins/infra/plugins/jobs/server";
import { isMain } from "@plugins/infra/plugins/runtime-identity/core";
import { getWorktreeRoot } from "@plugins/infra/plugins/spawn/core";
import { reportIdKind } from "@plugins/reports/core";
import { _reports, ReportRecorded } from "@plugins/reports/server";
import { MAIN_DEPLOY_FAILURE_REPORTS } from "@plugins/build/plugins/converge/core";
import { findSubjectTask } from "@plugins/tasks/plugins/task-subject/server";
import { deliverEventTurn } from "@plugins/tasks/plugins/orchestration/plugins/message/server";
import { releaseInCommit } from "@plugins/upstream/core";
import { releaseVersion } from "@plugins/upstream/plugins/release/core";
import { upstreamReleaseSubject } from "../../shared/subject";
import { releaseHeld } from "./release-status";
import { upstreamLog as log } from "./log";

const FAILURE_KINDS: ReadonlySet<string> = new Set(
  Object.values(MAIN_DEPLOY_FAILURE_REPORTS),
);

/**
 * A failed deploy of main that holds an update's merge wakes that update's
 * conversation, with the report.
 *
 * The update agent owns the update until main serves it (the merge prompt's
 * step 6: it waits with `./equin await main-deploy`). This covers the deploys
 * nobody waits on: the user landed the push after the agent ended its turn,
 * the agent's conversation was closed, or a later redeploy failed. Without it,
 * a failure on a clone is a report nobody reads.
 *
 * "Holds the merge" is read from where the update stands, not from the
 * report: the release is merged into local `main` but the build main serves
 * does not hold it yet (`releaseHeld({ installed: false })`) — so a deploy failing now is
 * a failed deploy of the update. A report that names the commit it failed on
 * (`build-failed`: the commit the build built) must also hold the release; the
 * others are filed by the run deploying main's current HEAD, which holds it.
 *
 * The database major upgrade (`pg-major-upgrade-failed`) is the one failure
 * that comes AFTER the new backend is up — the convergence run upgrades the
 * cluster once main serves the release declaring the new major — so it is
 * about the newest update main holds, installed or not (`releaseHeld`).
 *
 * Not covered: a gateway follow that fails after the build deployed
 * (`installed` is then true) and an
 * occurrence of a report another task already owns (the engine announces only
 * unowned reports). The agent's own `./equin await main-deploy` waits through
 * the gateway follow, which is where those show.
 *
 * Main only: only main installs anything. Every unowned report recorded on main
 * enqueues one cheap run; all but the failure kinds stop at the first read.
 */
export const deployFailureWakeJob = defineJob({
  name: "upstream.deploy-failure-wake",
  description:
    "Wakes an update task's conversation when main's deploy of its merged release fails (main-deploy-failed, build-failed, gateway-restart-failed, pg-major-upgrade-failed), with the report.",
  hold: "seconds",
  input: z.object({ reportId: z.string() }),
  event: z.never(),
  dedup: "none",
  run: async ({ input }) => {
    if (!isMain()) return;
    const [row] = await db
      .select({
        id: _reports.id,
        kind: _reports.kind,
        message: _reports.message,
        lastCommit: _reports.lastCommit,
      })
      .from(_reports)
      .where(eq(_reports.id, reportIdKind.key(input.reportId)));
    if (!row || !FAILURE_KINDS.has(row.kind)) return;
    const update = await releaseHeld({
      installed:
        row.kind === MAIN_DEPLOY_FAILURE_REPORTS.database ? "either" : false,
    });
    if (update === null) return;
    if (
      row.kind === MAIN_DEPLOY_FAILURE_REPORTS.build &&
      (row.lastCommit === null ||
        !(await releaseInCommit(
          await getWorktreeRoot(),
          update.remote,
          update.latest,
          row.lastCommit,
        )))
    )
      return;
    const taskId = await findSubjectTask(upstreamReleaseSubject(update.latest));
    if (taskId === null) return;
    const version = releaseVersion(update.latest);
    const text =
      `Main's redeploy of the ${version} update failed: ${row.message} ` +
      `(report ${row.id}, kind \`${row.kind}\`). This conversation owns the update until main ` +
      `serves it: investigate it (Debug → Reports on main, \`./equin await main-deploy\` for ` +
      `where the deploy stands), fix what is yours to fix, tell the user what failed and what ` +
      `you did, and offer to file it as a GitHub issue on the upstream repository with the ` +
      `report attached — send nothing until the user approves.`;
    const delivery = await deliverEventTurn(
      taskId,
      { userText: {}, text: () => text },
      // The update is the agent's until main serves it, closed or not.
      { ifClosed: "reopen" },
    );
    log.publish(
      `deploy failure ${row.id} (${row.kind}) → update task ${taskId}: ${delivery.kind}` +
        (delivery.kind === "resume-blocked" ? ` — ${delivery.message}` : ""),
    );
  },
});

export const deployFailureWake = ReportRecorded({
  id: "upstream.deploy-failure-wake",
  onRecorded: (reportId) => void deployFailureWakeJob.enqueue({ reportId }),
});
