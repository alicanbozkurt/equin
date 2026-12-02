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
