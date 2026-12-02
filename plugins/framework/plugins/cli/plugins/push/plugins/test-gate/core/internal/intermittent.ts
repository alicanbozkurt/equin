import type { ReportFixState } from "@plugins/reports/core";

/**
 * How many more times a file that failed in the batch and again on its own is
 * run alone at HEAD before it refuses the push — only when main already knows
 * it as intermittent (see {@link knownIntermittence}), since a pass then
 * waives it. Stops at the first pass. A file this change breaks for real fails
 * every one (2 + 3 runs); a flake failing half its runs refuses an unrelated
 * change 1 time in 32 instead of 1 in 4 (batch + alone, the 2026-12-01
 * incident: task-1796165227-mq9h3x). A file that fails all of them then runs
 * at the merge base as many times: a flake failing most of its runs fails
 * all five here often, and is told from a break only by the base failing
 * too (2026-12-02, report-1796171001-alfjwi).
 */
export const INTERMITTENT_RERUNS = 3;

/** Main's `test-failing` report on the file, as the gate read it. */
export interface MainReport {
  reportId: string;
  fixState: ReportFixState;
}

/**
 * Why the gate takes a file as already failing SOMETIMES at the code this
 * change started from:
 * - `report` — main's own runner confirmed it failing (two failing runs on
 *   main's code) and no fix of it has landed and held (`open` / `regressed`);
 * - `failed-at-base` — runs at exactly the merge base's code (any checkout's)
 *   recorded failures, even if more of them passed.
 */
export type Intermittence =
  | { kind: "report"; report: MainReport }
  | {
      kind: "failed-at-base";
      failedRuns: number;
      /** Every case those runs saw fail. */
      failedCaseIds: readonly string[];
    };

/**
 * What main already knows of `path` failing at the merge base's code — the
 * evidence a pass on a rerun needs to waive a failure. Empty: nothing says the
 * base can fail, so a failure here is this change's until shown otherwise
 * (an intermittent one included: the change may have made it so).
 */
export function knownIntermittence(
  report: MainReport | null,
  baseFailures: readonly { failedCaseIds: readonly string[] }[],
): Intermittence[] {
  const out: Intermittence[] = [];
  if (
    report !== null &&
    (report.fixState === "open" || report.fixState === "regressed")
  )
    out.push({ kind: "report", report });
  if (baseFailures.length > 0)
    out.push({
      kind: "failed-at-base",
      failedRuns: baseFailures.length,
      failedCaseIds: [...new Set(baseFailures.flatMap((v) => v.failedCaseIds))],
    });
  return out;
}

/** One sentence per piece of evidence, for the gate's warning or refusal. */
export function describeIntermittence(i: Intermittence): string {
  return i.kind === "report"
    ? `main's report ${i.report.reportId} (${i.report.fixState}) says it fails on main`
    : `${i.failedRuns} recorded run(s) at the merge base's code failed it`;
}
