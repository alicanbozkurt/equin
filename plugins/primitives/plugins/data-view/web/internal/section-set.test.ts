import { describe, expect, test } from "bun:test";
import {
  createDateFormatter,
  DEFAULT_DATE_FORMAT_PREFS,
} from "@plugins/fields/plugins/date/plugins/format/core/testing";
import {
  clause,
  type Filter,
} from "@plugins/network/plugins/live/plugins/filter/core";
import type { FieldDef, FieldGrouping } from "../../core";
import { partitionIntoSections } from "./use-data-view-sections";
import { sectionSetOf } from "./section-set";

// A section's whole set (`headerActions`' `whole`): the read's filter and the
// span its bucket declares, carried from the grouping through the partition.

type Row = { id: string; at: number };

/** Buckets by tens; each bucket declares its span. */
const TENS: FieldGrouping = {
  id: "tens",
  label: "Tens",
  plan: () => (value) => {
    const n = Math.floor(Number(value) / 10) * 10;
    return {
      key: `t${n}`,
      label: String(n),
      order: n,
      span: { from: n, to: n + 10 },
    };
  },
};

const FIELDS: FieldDef<Row>[] = [
  { id: "id", label: "Id", type: "text", value: (r) => r.id, primary: true },
  { id: "at", label: "At", type: "number", value: (r) => r.at },
];

function sections() {
  return partitionIntoSections(
    [
      { id: "a", at: 3 },
      { id: "b", at: 14 },
      { id: "c", at: 17 },
    ],
    FIELDS,
    { fieldId: "at", groupingId: "tens" },
    (r) => r.id,
    {
      now: 0,
      format: createDateFormatter(DEFAULT_DATE_FORMAT_PREFS),
      order: "asc",
      resolveGrouping: () => TENS,
    },
  );
}

const where = clause("kind", "eq", "x") as Filter;

describe("a section's whole set", () => {
  test("the partition carries each bucket's span to its section", () => {
    expect(sections().map((s) => [s.key, s.span])).toEqual([
      ["t0", { from: 0, to: 10 }],
      ["t10", { from: 10, to: 20 }],
    ]);
  });

  test("named from the read and the span", () => {
    const [, tens] = sections();
    expect(sectionSetOf(tens!, { where, groupColumn: "at_col" })).toEqual({
      where,
      column: "at_col",
      from: 10,
      to: 20,
    });
  });

  test("none without a read, a grouped column or a span", () => {
    const [first] = sections();
    expect(sectionSetOf(first!, null)).toBeNull();
    expect(sectionSetOf(first!, { where, groupColumn: null })).toBeNull();
    const { span: _span, ...noSpan } = first!;
    expect(sectionSetOf(noSpan, { where, groupColumn: "at_col" })).toBeNull();
  });
});
