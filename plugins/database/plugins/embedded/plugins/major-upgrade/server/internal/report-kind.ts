import { ReportKind } from "@plugins/reports/server";
import type { ReportRow } from "@plugins/reports/server";
import {
  describeUpgradeFailure,
  PG_MAJOR_UPGRADE_FAILED_KIND,
  PgMajorUpgradeFailedSchema,
  type PgMajorUpgradeFailed,
} from "../../core";

// Filed through the report outbox by whatever ran the upgrader (`./equin db
// upgrade`, the convergence run) when a window failed and rolled back, or an
// upgrade is blocked. One standing row per crossing: while it stands, the
// cluster is still on the old major.
export const pgMajorUpgradeFailedKind = ReportKind({
  kind: PG_MAJOR_UPGRADE_FAILED_KIND,
  schema: PgMajorUpgradeFailedSchema,
  fingerprint: (d: PgMajorUpgradeFailed) =>
    `${PG_MAJOR_UPGRADE_FAILED_KIND}:${d.from}-${d.to}`,
  meta: {
    tag: `[${PG_MAJOR_UPGRADE_FAILED_KIND}]`,
    notif: "The PostgreSQL major upgrade did not run",
    variant: "error",
    category: "error",
  },
  renderTask: (row: ReportRow) => {
    const d = PgMajorUpgradeFailedSchema.parse(row.data);
    return {
      title: `[${PG_MAJOR_UPGRADE_FAILED_KIND}] ${describeUpgradeFailure(d)}`,
      description: renderDescription(row, d),
    };
  },
});

function renderDescription(row: ReportRow, d: PgMajorUpgradeFailed): string {
  return [
    `**${describeUpgradeFailure(d)}**`,
    "",
    d.step === "blocked"
      ? `The upgrade of the embedded cluster from PostgreSQL ${d.from} to ${d.to} cannot run on its own. Nothing was stopped.`
      : !d.stillServing
        ? `The upgrade window failed and the cluster could not be started again: **equin is down**. The pointer names PostgreSQL ${d.onMajor}'s data dir; PostgreSQL ${d.from}'s was never modified.`
        : d.step === "fixups"
          ? `The cluster is on PostgreSQL ${d.to} and serving, but a fixup failed (the backends came back anyway: the new cluster may already hold writes, so it is not rolled back). The next \`./equin db upgrade\` reruns the fixups on the live cluster.`
          : d.onMajor === d.from
            ? `The upgrade window failed and rolled back: the cluster is on PostgreSQL ${d.from} and running, its data as before the window (the old data dir is never modified). The failure mark (\`postgres/upgrade-failed.json\`) stops any automatic retry.`
            : `The upgrade window failed and the rollback could not complete: the cluster runs on PostgreSQL ${d.to}, which took no app write before the failure. PostgreSQL ${d.from}'s data dir was never modified.`,
    "",
    `**Step:** \`${d.step}\``,
    `**At:** ${d.at}`,
    "",
    "**Error:**",
    "",
    "```",
    d.error,
    "```",
    ...(d.outputTail
      ? ["", "**Output (tail):**", "", "```", d.outputTail, "```"]
      : []),
    "",
    "**What to do:** `./equin db upgrade --check` re-runs the live pre-check (no downtime) and prints the plan. " +
      "Fix the cause, then `./equin db upgrade --retry` (it clears the mark and runs the upgrade). " +
      "Design and steps: `plugins/database/plugins/embedded/plugins/major-upgrade/CLAUDE.md`.",
    "",
    `**Occurrences:** ${row.count}`,
    `**First seen:** ${row.firstSeenAt.toISOString()}`,
    `**Last seen:** ${row.lastSeenAt.toISOString()}`,
  ].join("\n");
}
