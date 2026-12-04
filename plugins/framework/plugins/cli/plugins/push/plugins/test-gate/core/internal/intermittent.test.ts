import { describe, expect, test } from "bun:test";
import {
  describeIntermittence,
  flakedAtOtherCode,
  knownIntermittence,
} from "./intermittent";

describe("knownIntermittence", () => {
  test("nothing known: no report, no failure at the base", () => {
    expect(knownIntermittence(null, [], null)).toEqual([]);
  });

  test("an open or regressed report counts; a pending or fixed one does not", () => {
    for (const fixState of ["open", "regressed"] as const)
      expect(
        knownIntermittence({ reportId: "report-1", fixState }, [], null),
      ).toEqual([
        { kind: "report", report: { reportId: "report-1", fixState } },
      ]);
    for (const fixState of ["pending", "fixed"] as const)
      expect(
        knownIntermittence({ reportId: "report-1", fixState }, [], null),
      ).toEqual([]);
  });

  test("failures at the base are counted, their cases merged", () => {
    const got = knownIntermittence(
      null,
      [{ failedCaseIds: ["a", "b"] }, { failedCaseIds: ["b", "c"] }],
      null,
    );
    expect(got).toEqual([
      { kind: "failed-at-base", failedRuns: 2, failedCaseIds: ["a", "b", "c"] },
    ]);
    expect(describeIntermittence(got[0]!)).toBe(
      "2 recorded run(s) at the merge base's code failed it",
    );
  });
});

const pass = {
  outcome: "passed" as const,
  cases: 17,
  failedCaseIds: [],
  slug: "other",
};
const fail = (...ids: string[]) => ({
  outcome: "failed" as const,
  cases: 17,
  failedCaseIds: ids,
  slug: "other",
});

describe("flakedAtOtherCode", () => {
  test("the incident: another digest both passed the file and failed the case failing here", () => {
    const got = flakedAtOtherCode(
      new Map([
        ["d1", [pass, fail("seed 5")]],
        ["d2", [fail("seed 5"), pass]],
        ["d3", [pass]],
      ]),
      ["base", "head"],
      "own",
      ["seed 5"],
    );
    expect(got).toEqual({
      kind: "flaked-at-other-code",
      digests: 2,
      failedCaseIds: ["seed 5"],
    });
    expect(knownIntermittence(null, [], got)).toEqual([got!]);
    expect(describeIntermittence(got!)).toBe(
      "at 2 other code(s) recorded runs both passed it and failed the case failing here (seed 5)",
    );
  });

  test("a digest that only failed proves no flake: that code may simply be broken", () => {
    expect(
      flakedAtOtherCode(new Map([["d1", [fail("x"), fail("x")]]]), [], "own", [
        "x",
      ]),
    ).toBeNull();
  });

  test("another case flaking elsewhere is no evidence for the case failing here", () => {
    expect(
      flakedAtOtherCode(new Map([["d1", [pass, fail("y")]]]), [], "own", ["x"]),
    ).toBeNull();
  });

  test("the merge base's and HEAD's digests are skipped", () => {
    const m = new Map([
      ["base", [pass, fail("x")]],
      ["head", [pass, fail("x")]],
    ]);
    expect(flakedAtOtherCode(m, ["base", "head"], "own", ["x"])).toBeNull();
  });

  test("a zero-case pass or a failure naming no case is no evidence", () => {
    const empty = { ...pass, cases: 0 };
    expect(
      flakedAtOtherCode(new Map([["d1", [empty, fail("x")]]]), [], "own", [
        "x",
      ]),
    ).toBeNull();
    expect(
      flakedAtOtherCode(new Map([["d1", [pass, fail()]]]), [], "own", []),
    ).toBeNull();
  });

  test("a case failing here that never flaked elsewhere withholds the evidence: it may be this change's break", () => {
    expect(
      flakedAtOtherCode(new Map([["d1", [pass, fail("y")]]]), [], "own", [
        "x",
        "y",
      ]),
    ).toBeNull();
  });

  test("this checkout's own runs vouch for nothing: its earlier digests hold this change", () => {
    const own = { slug: "own" };
    expect(
      flakedAtOtherCode(
        new Map([
          [
            "d1",
            [
              { ...pass, ...own },
              { ...fail("x"), ...own },
            ],
          ],
        ]),
        [],
        "own",
        ["x"],
      ),
    ).toBeNull();
  });
});
