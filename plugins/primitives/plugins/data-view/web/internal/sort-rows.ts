import {
  compareScalars,
  readingKey,
} from "@plugins/network/plugins/live/plugins/filter/core";
import { valuePosition } from "../../core";
import type { FieldDef, FieldValue, SortRule } from "../../core";

/** Coerce a FieldValue to a comparable number|string (Date→ms, bool→0/1, …). */
export function comparable(value: FieldValue): number | string {
  if (value instanceof Date) return value.getTime();
  if (typeof value === "boolean") return Number(value);
  if (typeof value === "number") return value;
  return String(value ?? "");
}

export function compareScalar(a: number | string, b: number | string): number {
  return typeof a === "number" && typeof b === "number"
    ? a - b
    : String(a).localeCompare(String(b));
}

/**
 * What a sort on a field compares: its value as it compares — or, for an
 * ordinal field (`valueOrder`), the value's position in its declared order,
 * and for a reading-order text field (`textOrder`), the value's reading-order
 * key, as the server orders a live window by them. A NULL or unlisted value
 * has no key (`null`): it sorts after every other value in BOTH directions,
 * as the server's NULLS LAST does.
 */
function sortKeyOf<TRow>(
  field: Pick<FieldDef<TRow>, "valueOrder" | "textOrder">,
  value: (row: TRow) => FieldValue,
): (row: TRow) => number | string | null {
  if (field.textOrder === "reading") {
    return (row) => {
      const v = value(row);
      return v === null || v === undefined ? null : readingKey(String(v));
    };
  }
  if (field.valueOrder === undefined) return (row) => comparable(value(row));
  const position = valuePosition(field.valueOrder);
  return (row) => position(value(row));
}

/**
 * How text compares where no field says otherwise: `"locale"` (an in-memory
 * list: the browser's `localeCompare`) or `"code-point"` (rows a server
 * ordered — a live tree placing a row among the siblings a window sent: the
 * database's order, so the row lands where the server would put it). A
 * reading-order field's keys always compare by code point.
 */
export type TextComparison = "locale" | "code-point";

/**
 * The field ids of the sort rules that do not resolve against `fields` — the
 * field is gone (a deleted custom column, a renamed id, a contributor that did
 * not load) or has no `value` to order by. A view with any is never run with
 * them dropped: the body renders its `rule-error` (`resolveBodyState`, loading
 * while the deferred tier may still contribute the field), the same arm a live
 * source's `UnavailableSortRuleError` takes.
 */
export function unsortableRules<TRow>(
  rules: readonly SortRule[],
  fields: readonly FieldDef<TRow>[],
): string[] {
  return rules
    .filter((rule) => !fields.find((f) => f.id === rule.fieldId)?.value)
    .map((rule) => rule.fieldId);
}

/**
 * Build a stable multi-level comparator from the rule list. Resolves each rule to
 * its field's `value` projection ONCE (outside the hot compare loop). A rule
 * that does not resolve never reaches here in a rendered view — the body
 * refuses it first ({@link unsortableRules}) — so skipping it is only the
 * shape of the loop. Returns `null` when no rule resolves (caller skips
 * sorting → preserves source order).
 *
 * Stability: relies on `Array.prototype.sort` being stable (guaranteed in modern
 * V8/Bun) so a full tie (every rule compares equal) preserves the incoming source
 * order — the implicit final tie-break.
 */
export function makeSortComparator<TRow>(
  rules: SortRule[],
  fields: FieldDef<TRow>[],
  text: TextComparison = "locale",
): ((a: TRow, b: TRow) => number) | null {
  const resolved = rules
    .map((rule) => {
      const field = fields.find((f) => f.id === rule.fieldId);
      if (!field?.value) return null;
      return {
        key: sortKeyOf(field, field.value),
        dir: rule.direction,
        byCodePoint: text === "code-point" || field.textOrder === "reading",
      };
    })
    .filter(
      (
        r,
      ): r is {
        key: (row: TRow) => number | string | null;
        dir: "asc" | "desc";
        byCodePoint: boolean;
      } => r !== null,
    );
  if (resolved.length === 0) return null;
  return (a, b) => {
    for (const { key, dir, byCodePoint } of resolved) {
      const ka = key(a);
      const kb = key(b);
      // No position (an ordinal's NULL / unlisted value): last either way.
      if (ka === null || kb === null) {
        if (ka !== kb) return ka === null ? 1 : -1;
        continue;
      }
      const cmp =
        byCodePoint && typeof ka === "string" && typeof kb === "string"
          ? compareScalars(ka, kb)
          : compareScalar(ka, kb);
      if (cmp !== 0) return dir === "desc" ? -cmp : cmp;
    }
    return 0; // full tie → Array.sort stability preserves source/rank order
  };
}
