import {
  asciiLower,
  type Filter,
} from "@plugins/network/plugins/live/plugins/filter/core";
import { labelOfBundle } from "../../core";

/**
 * What a residual's root conjuncts say about the threads that can pass it,
 * as far as sorting's own table can answer: `needs` (a `needsYou = true`
 * conjunct), `bundles` (a `bundle` conjunct over built-in bundles), or
 * `null` (nothing sorting stores decides it — a bundled label's value, read
 * from the thread's labels, or any other residual).
 *
 * Each spelling the filter language gives "is this bundle" counts: `eq`,
 * `in`, and `eqCi` — the text filter's "is", which a bundle view's locked
 * rule lowers to. The built-in ids are lower-case ASCII, so `eqCi` names
 * the same bundle as `eq` of its folded operand.
 */
export function candidateClause(
  residual: Filter,
): { kind: "needs" } | { kind: "bundles"; values: string[] } | null {
  const conjuncts: readonly Filter[] =
    "and" in residual ? residual.and : [residual];
  for (const c of conjuncts) {
    if (!("column" in c)) continue;
    const clause = c as { column: string; op: string; operand?: unknown };
    if (
      clause.column === "needsYou" &&
      clause.op === "eq" &&
      clause.operand === true
    ) {
      return { kind: "needs" };
    }
    if (clause.column !== "bundle") continue;
    const values =
      clause.op === "eq"
        ? [clause.operand]
        : clause.op === "eqCi" && typeof clause.operand === "string"
          ? [asciiLower(clause.operand)]
          : clause.op === "in"
            ? (clause.operand as unknown[])
            : null;
    if (
      values === null ||
      values.some((v) => typeof v !== "string" || labelOfBundle(v) !== null)
    )
      continue;
    return { kind: "bundles", values: values as string[] };
  }
  return null;
}
