import type { RecordedVerdict } from "@plugins/framework/plugins/cli/plugins/test/plugins/main-standing/core";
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
 *   recorded failures, even if more of them passed;
 * - `flaked-at-other-code` — at some other code (another digest: neither the
 *   merge base's nor HEAD's), recorded runs both passed the file and failed a
 *   case that fails here: that case is nondeterministic, whatever the change.
 *   The only evidence a file with a wide import closure can have: its digest
 *   moves on nearly every commit, so runs at exactly the merge base's code
 *   are rare, and main's runner files a report only on two failing runs in a
 *   row, which a flake failing one run in eight seldom gives (2026-12-04,
 *   doc-rank.test.ts: 45 of 334 recorded runs failed, every one on the same
 *   seeded case, across ~40 digests, main's own and the gate's base runs
 *   included — no report, no failure at the merge base, and the gate refused
 *   a change to infra/worktree for it).
 */
export type Intermittence =
  | { kind: "report"; report: MainReport }
  | {
      kind: "failed-at-base";
      failedRuns: number;
      /** Every case those runs saw fail. */
      failedCaseIds: readonly string[];
    }
  | {
      kind: "flaked-at-other-code";
      /** How many other digests showed it both passing and failing. */
      digests: number;
      /** The cases failing here those digests saw fail. */
      failedCaseIds: readonly string[];
    };

/** The verdict fields {@link flakedAtOtherCode} reads. */
type Verdict = Pick<
  RecordedVerdict,
  "outcome" | "cases" | "failedCaseIds" | "slug"
>;

/**
 * Whether other code proved EVERY case failing here (`failingHere`)
 * nondeterministic: at a digest other than `skipDigests` (the merge base's,
 * which `failed-at-base` covers, and HEAD's), a recorded run passed the file
 * with at least one case AND a recorded run failed that case. Runs in
 * `ownSlug` (this checkout) are left out: its earlier digests hold this
 * change's own code, so a flake it introduced would vouch for itself.
 * Every case, not one: a case this change breaks for good beside one that
 * flakes elsewhere must not borrow its evidence (the reruns that follow
 * waive on any pass, the base reruns on any matching failure). Null when
 * not proven — a failure naming no case (a load error) or a zero-case pass
 * is no evidence.
 */
export function flakedAtOtherCode(
  byDigest: ReadonlyMap<string, readonly Verdict[]>,
  skipDigests: readonly string[],
  ownSlug: string,
  failingHere: readonly string[],
): Extract<Intermittence, { kind: "flaked-at-other-code" }> | null {
  const here = new Set(failingHere);
  const cases = new Set<string>();
  let digests = 0;
  for (const [digest, all] of byDigest) {
    if (skipDigests.includes(digest)) continue;
    const verdicts = all.filter((v) => v.slug !== ownSlug);
    if (!verdicts.some((v) => v.outcome === "passed" && v.cases > 0)) continue;
    const failed = verdicts
      .filter((v) => v.outcome === "failed")
      .flatMap((v) => v.failedCaseIds)
      .filter((c) => here.has(c));
    if (failed.length === 0) continue;
    digests++;
    for (const c of failed) cases.add(c);
  }
  return failingHere.length === 0 || failingHere.some((c) => !cases.has(c))
    ? null
    : { kind: "flaked-at-other-code", digests, failedCaseIds: [...cases] };
}

/**
 * What main already knows of `path` failing at the merge base's code — the
 * evidence a pass on a rerun needs to waive a failure. Empty: nothing says the
 * base can fail, so a failure here is this change's until shown otherwise
 * (an intermittent one included: the change may have made it so).
 */
export function knownIntermittence(
  report: MainReport | null,
  baseFailures: readonly { failedCaseIds: readonly string[] }[],
  elsewhere: Extract<Intermittence, { kind: "flaked-at-other-code" }> | null,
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
  if (elsewhere !== null) out.push(elsewhere);
  return out;
}

/** One sentence per piece of evidence, for the gate's warning or refusal. */
export function describeIntermittence(i: Intermittence): string {
  switch (i.kind) {
    case "report":
      return `main's report ${i.report.reportId} (${i.report.fixState}) says it fails on main`;
    case "failed-at-base":
      return `${i.failedRuns} recorded run(s) at the merge base's code failed it`;
    case "flaked-at-other-code":
      return `at ${i.digests} other code(s) recorded runs both passed it and failed ${i.failedCaseIds.length === 1 ? "the case" : "cases"} failing here (${i.failedCaseIds.slice(0, 3).join("; ")})`;
  }
}
