/**
 * The `deploy-script-fault` report: **a deploy run failed because equin's own
 * script or command broke on the box** — the CLI connected, ran what it
 * generated, and it exited non-zero (or the CLI itself crashed without
 * declaring a failure).
 *
 * A refusal (a never-verified server, a missing bundle, an unapproved deploy
 * secret) is the user's to act on and stays a run verdict and a site banner.
 * A fault is a bug in our code, which nothing used to alert on:
 * drun-1796476448-mvc49e failed in converge on a generated `find` that could
 * not return to /root, filed nothing, and ~6 h of website fixes did not ship
 * while the banner waited to be looked at. The classification is the CLI's,
 * declared where it exits (`breakOnBox` / `sshFailed`, the `deploy-fault:`
 * line); this file only files what it declared.
 *
 * Deduped per deployment and failing step, so re-running a deploy that hits
 * the same bug counts on one row instead of opening a new one.
 */
import { z } from "zod";
import { ReportKind, type ReportRow } from "@plugins/reports/server";
import type { ReportInput } from "@plugins/reports/core";
import type { DeployFault } from "../../core/refusal";

export const DEPLOY_SCRIPT_FAULT_KIND = "deploy-script-fault";

/** The most of the box's output a task body quotes (its tail). */
const OUTPUT_MAX = 8_000;

const DeployScriptFaultPayloadSchema = z.object({
  deploymentId: z.string(),
  compositionId: z.string(),
  serverId: z.string(),
  /** The run this occurrence failed — the latest one, as the upsert refreshes. */
  runId: z.string(),
  verb: z.string(),
  /** The leg (`converge` / `ship` / `restart`) the step ran in. */
  leg: z.string(),
  /** The failing step, as the CLI named it — part of the dedup key. */
  step: z.string(),
  /** The run's verdict sentence, as the site banner shows it. */
  message: z.string(),
  /** The box's own output (its stderr tail). */
  output: z.string(),
});
export type DeployScriptFaultPayload = z.infer<
  typeof DeployScriptFaultPayloadSchema
>;

export function deployScriptFaultFingerprint(
  d: Pick<DeployScriptFaultPayload, "deploymentId" | "step">,
): string {
  return `${DEPLOY_SCRIPT_FAULT_KIND}:${d.deploymentId}:${d.step}`;
}

export const deployScriptFaultKind = ReportKind({
  kind: DEPLOY_SCRIPT_FAULT_KIND,
  schema: DeployScriptFaultPayloadSchema,
  fingerprint: (d: DeployScriptFaultPayload) => deployScriptFaultFingerprint(d),
  meta: {
    tag: "[deploy]",
    notif: "A deploy script broke on the box",
    variant: "error",
    category: "error",
  },
  renderTask: (row: ReportRow) => {
    const d = DeployScriptFaultPayloadSchema.parse(row.data);
    return {
      title: `[deploy] ${d.step} broke on the box deploying ${d.compositionId}`,
      description: [
        `Deploy run \`${d.runId}\` (${d.verb}) of \`${d.compositionId}\` failed ` +
          `in its \`${d.leg}\` leg at step \`${d.step}\`. The CLI connected ` +
          "and ran equin's own generated step, and the box said no: this is a " +
          "bug in the deploy code (`framework/cli/deploy`), not a refusal for " +
          "the user — until it is fixed, nothing ships to this site.",
        "",
        `**Verdict:** ${d.message}`,
        "",
        "**The box's output (tail):**",
        "",
        "```",
        tail(d.output),
        "```",
        "",
        "The full transcript is the `deploy` log channel; the generated " +
          "script is left in `/tmp` on the host. Read the box with " +
          "`./equin box run`.",
        "",
        `**Deployment:** \`${d.deploymentId}\``,
        `**Server:** \`${d.serverId}\``,
        `**Occurrences:** ${row.count}`,
        `**First seen:** ${row.firstSeenAt.toISOString()}`,
        `**Last seen:** ${row.lastSeenAt.toISOString()}`,
      ].join("\n"),
    };
  },
});

/** The run a fault happened in, as its ledger row names it. */
export interface FaultedRun {
  readonly runId: string;
  readonly deploymentId: string;
  readonly compositionId: string;
  readonly serverId: string;
  readonly verb: string;
  readonly leg: string;
}

/**
 * What a closed leg files: its fault's report, or null for a success, a
 * refusal or a killed leg. Pure; `closeDeployRow` records it, once, as the
 * writer that stamped the run.
 */
export function reportForClosedLeg(
  run: FaultedRun,
  failure: {
    readonly message: string;
    readonly fault: DeployFault | null;
  } | null,
): ReportInput | null {
  if (failure === null || failure.fault === null) return null;
  return deployScriptFaultReport(run, failure.message, failure.fault);
}

/** The report one fault files (pure: the caller records it). */
export function deployScriptFaultReport(
  run: FaultedRun,
  message: string,
  fault: DeployFault,
): ReportInput {
  const data: DeployScriptFaultPayload = {
    deploymentId: run.deploymentId,
    compositionId: run.compositionId,
    serverId: run.serverId,
    runId: run.runId,
    verb: run.verb,
    leg: run.leg,
    step: fault.step,
    message,
    output: fault.output,
  };
  return {
    kind: DEPLOY_SCRIPT_FAULT_KIND,
    source: "server-deploy-run",
    message: `Deploy of ${run.compositionId} broke on the box at ${fault.step}: ${message}`,
    data,
  };
}

function tail(value: string): string {
  return value.length <= OUTPUT_MAX
    ? value
    : `… [${value.length - OUTPUT_MAX} chars trimmed]\n${value.slice(-OUTPUT_MAX)}`;
}
