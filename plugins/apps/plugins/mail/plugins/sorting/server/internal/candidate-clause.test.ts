import { describe, expect, it } from "bun:test";
import type { Filter } from "@plugins/network/plugins/live/plugins/filter/core";
import { candidateClause } from "./candidate-clause";

const inbox: Filter = {
  column: "mailboxes",
  op: "hasAny",
  operand: ["role:inbox"],
};

describe("the residual conjunct that names sorting's candidates", () => {
  it("reads every spelling of 'this built-in bundle'", () => {
    for (const bundle of [
      { column: "bundle", op: "eq", operand: "promotional" },
      // A bundle view's locked rule: the text filter's "is".
      { column: "bundle", op: "eqCi", operand: "Promotional" },
      { column: "bundle", op: "in", operand: ["promotional"] },
    ] as Filter[]) {
      expect(candidateClause({ and: [bundle, inbox] })).toEqual({
        kind: "bundles",
        values: ["promotional"],
      });
    }
  });

  it("reads needs-you", () => {
    expect(
      candidateClause({
        and: [inbox, { column: "needsYou", op: "eq", operand: true }],
      }),
    ).toEqual({ kind: "needs" });
  });

  it("names none for a label's bundle, a negation, or no sorting column", () => {
    expect(
      candidateClause({ column: "bundle", op: "eq", operand: "l:Label_1" }),
    ).toBeNull();
    expect(
      candidateClause({ column: "bundle", op: "ne", operand: "code" }),
    ).toBeNull();
    expect(candidateClause(inbox)).toBeNull();
    expect(
      candidateClause({
        and: [inbox, { column: "pinned", op: "eq", operand: true }],
      }),
    ).toBeNull();
  });
});

describe("Pending's conjunct: the threads still sorting or that could not be", () => {
  it("reads is, is-any-of and an or of is", () => {
    const or: Filter = {
      or: [
        { column: "sortState", op: "eqCi", operand: "sorting" },
        { column: "sortState", op: "eqCi", operand: "failed" },
      ],
    };
    expect(candidateClause({ and: [inbox, or] })).toEqual({
      kind: "states",
      values: ["sorting", "failed"],
    });
    expect(
      candidateClause({ column: "sortState", op: "eq", operand: "sorting" }),
    ).toEqual({ kind: "states", values: ["sorting"] });
    expect(
      candidateClause({
        column: "sortState",
        op: "in",
        operand: ["failed"],
      }),
    ).toEqual({ kind: "states", values: ["failed"] });
  });

  it("names none for sorted, or an or mixing in another column", () => {
    expect(
      candidateClause({ column: "sortState", op: "eq", operand: "sorted" }),
    ).toBeNull();
    expect(
      candidateClause({
        or: [
          { column: "sortState", op: "eq", operand: "sorting" },
          { column: "needsYou", op: "eq", operand: true },
        ],
      }),
    ).toBeNull();
  });
});
