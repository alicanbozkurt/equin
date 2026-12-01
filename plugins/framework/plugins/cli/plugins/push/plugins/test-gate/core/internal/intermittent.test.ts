import { describe, expect, test } from "bun:test";
import { describeIntermittence, knownIntermittence } from "./intermittent";

describe("knownIntermittence", () => {
  test("nothing known: no report, no failure at the base", () => {
    expect(knownIntermittence(null, [])).toEqual([]);
  });

  test("an open or regressed report counts; a pending or fixed one does not", () => {
    for (const fixState of ["open", "regressed"] as const)
      expect(
        knownIntermittence({ reportId: "report-1", fixState }, []),
      ).toEqual([
        { kind: "report", report: { reportId: "report-1", fixState } },
      ]);
    for (const fixState of ["pending", "fixed"] as const)
      expect(
        knownIntermittence({ reportId: "report-1", fixState }, []),
      ).toEqual([]);
  });

  test("failures at the base are counted, their cases merged", () => {
    const got = knownIntermittence(null, [
      { failedCaseIds: ["a", "b"] },
      { failedCaseIds: ["b", "c"] },
    ]);
    expect(got).toEqual([
      { kind: "failed-at-base", failedRuns: 2, failedCaseIds: ["a", "b", "c"] },
    ]);
    expect(describeIntermittence(got[0]!)).toBe(
      "2 recorded run(s) at the merge base's code failed it",
    );
  });
});
