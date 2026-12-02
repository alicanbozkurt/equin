import { z } from "zod";
import { UPGRADE_STEPS } from "./records";

export const PG_MAJOR_UPGRADE_FAILED_KIND = "pg-major-upgrade-failed";

/**
 * The `pg-major-upgrade-failed` report: an upgrade window failed and rolled
 * back (the cluster stayed on `from`), a fixup failed once the new cluster was
 * up (it stays on `to`), or an upgrade is blocked. Filed through
 * the report outbox by whatever ran the upgrader (a CLI, the convergence run).
 */
export const PgMajorUpgradeFailedSchema = z.object({
  from: z.number().int(),
  to: z.number().int(),
  /** The step that failed, or `blocked` when the plan refused to run. */
  step: z.union([z.enum(UPGRADE_STEPS), z.literal("blocked")]),
  error: z.string(),
  /** The end of the failing tool's output (pg_upgrade's log, …), when there is one. */
  outputTail: z.string(),
  /** Whether the cluster is up (false: it is down — act now). */
  stillServing: z.boolean(),
  /** The major the pointer names now: `from` after a rollback, `to` when the rollback could not complete or a fixup failed after the start. */
  onMajor: z.number().int(),
  at: z.string(),
});
export type PgMajorUpgradeFailed = z.infer<typeof PgMajorUpgradeFailedSchema>;

export function describeUpgradeFailure(d: PgMajorUpgradeFailed): string {
  return d.step === "blocked"
    ? `PostgreSQL ${d.from} → ${d.to} upgrade blocked: ${d.error.split("\n", 1)[0]}`
    : `PostgreSQL ${d.from} → ${d.to} upgrade failed at "${d.step}" — ${d.stillServing ? `on ${d.onMajor}` : "the cluster is DOWN"}`;
}

export function pgMajorUpgradeFailedReport(d: PgMajorUpgradeFailed): {
  kind: string;
  message: string;
  data: PgMajorUpgradeFailed;
} {
  return {
    kind: PG_MAJOR_UPGRADE_FAILED_KIND,
    message: describeUpgradeFailure(d),
    data: PgMajorUpgradeFailedSchema.parse(d),
  };
}
