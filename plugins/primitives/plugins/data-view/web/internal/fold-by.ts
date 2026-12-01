import {
  atLeastCount,
  exactCount,
  foldGroupKey,
  type DataViewRowEntry,
  type DataViewSection,
  type DataViewSectionIdentity,
  type FieldDef,
  type FieldGrouping,
  type FieldGroupingSet,
  type FieldValue,
  type GroupingPlanContext,
  type GroupingRow,
} from "../../core";
import type { FoldKeep } from "./fold-sections";
import { IDENTITY_GROUPING } from "./identity-grouping";

/** The value a row folds under: its bucket's key, words and identity. */
export interface FoldBucket {
  key: string;
  label: string;
  identity?: DataViewSectionIdentity;
}

/**
 * The grouping a fold by a field keys its values with: the field type's
 * one-bucket-per-value grouping (an enum's options, a tag tree's tags), else
 * the identity grouping. Never a coarser one (a date's "smart" days): a fold
 * row stands for ONE value.
 */
export function foldGroupingOf(set: FieldGroupingSet): FieldGrouping {
  return set.groupings.find((g) => g.oneBucketPerValue) ?? IDENTITY_GROUPING;
}

/**
 * Plan the fold's buckets over `rows` (the field's grouping sees every value
 * first, as a section partition does): `(row) => bucket | null`, null for a
 * row holding no value — or one its grouping cannot bucket — which then
 * stays a row of its own.
 */
export function planFoldBuckets<TRow>(
  rows: readonly TRow[],
  field: FieldDef<TRow>,
  fields: readonly FieldDef<TRow>[],
  grouping: FieldGrouping,
  ctx: Pick<GroupingPlanContext, "now" | "format">,
): (row: TRow) => FoldBucket | null {
  const project = field.value;
  if (!project) {
    throw new Error(
      `[data-view] fold.by names field "${field.id}", which has no value to fold by.`,
    );
  }
  const values = new Map<TRow, FieldValue>();
  for (const row of rows) values.set(row, project(row) as FieldValue);
  const bucketOf = grouping.plan({
    now: ctx.now,
    format: ctx.format,
    values: [...values.values()].filter((v) => v != null),
    field: field as FieldDef<unknown>,
  });
  const byId = new Map(fields.map((f) => [f.id, f]));
  const reader = (row: TRow): GroupingRow => ({
    read: (fieldId) => {
      const companion = byId.get(fieldId)?.value;
      if (companion === undefined) {
        throw new Error(
          `[data-view] grouping "${grouping.id}" read field "${fieldId}", which this view ` +
            `does not list (or lists without a value).`,
        );
      }
      return companion(row);
    },
  });
  return (row) => {
    const value = values.has(row)
      ? values.get(row)
      : (project(row) as FieldValue);
    if (value == null) return null;
    const bucket = bucketOf(value, reader(row));
    if (!bucket) return null;
    const identity =
      bucket.icon === undefined &&
      bucket.tint === undefined &&
      bucket.swatch === undefined
        ? undefined
        : {
            ...(bucket.icon === undefined ? {} : { icon: bucket.icon }),
            ...(bucket.tint === undefined ? {} : { tint: bucket.tint }),
            ...(bucket.swatch === undefined ? {} : { swatch: bucket.swatch }),
          };
    return {
      key: bucket.key,
      label: bucket.label,
      ...(identity === undefined ? {} : { identity }),
    };
  };
}

/** Every row an entry stands for: its own (or its aggregate's members), then
 *  the rows attached beneath it. */
function rowsOf<TRow>(entry: DataViewRowEntry<TRow>): TRow[] {
  return [
    ...(entry.members ?? [entry.row]),
    ...(entry.children ?? []).flatMap(rowsOf),
  ];
}

/**
 * Pure fold-by step (testable without React), run where `foldSections` runs —
 * last, after partition, manual order, aggregation and attaching.
 *
 * Walking the sections in order, then each section's entries in order, an
 * entry the fold does not keep (`keep`) and whose row holds a value
 * (`bucketOf`) leaves its place: the value's FIRST such entry becomes the
 * value's fold row (its `foldGroup`, the entries as its `children`), every
 * later one joins it — whatever section it was in. So a fold row sits at its
 * value's first loaded row in the view's order (the newest under a date-desc
 * read), and rows loaded later join it rather than start a second one. A kept
 * entry, and one holding no value, stays where it is.
 *
 * Counts: a fold row counts once in its section, and a section's count drops
 * the entries that left it (a lower bound when it had both unloaded rows and
 * left ones, as `aggregateSections` does). A section left with no entry at
 * all — every row in a fold row placed earlier — is dropped, unless it pages
 * its own read or heads nested sections. A fold row's own `count` is its
 * loaded rows, a lower bound while the read can grow (`canGrow`).
 */
export function foldByValue<TRow>(
  sections: DataViewSection<TRow>[],
  opts: {
    fieldId: string;
    keep: FoldKeep<TRow>;
    bucketOf: (row: TRow) => FoldBucket | null;
    canGrow: boolean;
  },
): DataViewSection<TRow>[] {
  interface Group {
    bucket: FoldBucket;
    section: number;
    slot: number;
    entries: DataViewRowEntry<TRow>[];
  }
  const groups = new Map<string, Group>();
  const outs = sections.map((section, s) => {
    const flags = opts.keep(section.entries);
    const out: DataViewRowEntry<TRow>[] = [];
    section.entries.forEach((entry, i) => {
      const bucket = flags[i] ? null : opts.bucketOf(entry.row);
      if (!bucket) {
        out.push(entry);
        return;
      }
      const group = groups.get(bucket.key);
      if (group) {
        group.entries.push(entry);
        return;
      }
      groups.set(bucket.key, {
        bucket,
        section: s,
        slot: out.length,
        entries: [entry],
      });
      out.push(entry); // placeholder, rewritten below
    });
    return out;
  });
  if (groups.size === 0) return sections;
  for (const { bucket, section, slot, entries } of groups.values()) {
    const rows = entries.flatMap(rowsOf);
    outs[section]![slot] = {
      row: entries[0]!.row,
      key: foldGroupKey(opts.fieldId, bucket.key),
      children: entries,
      foldGroup: {
        fieldId: opts.fieldId,
        valueKey: bucket.key,
        label: bucket.label,
        ...(bucket.identity === undefined ? {} : { identity: bucket.identity }),
        count: opts.canGrow
          ? atLeastCount(rows.length)
          : exactCount(rows.length),
        rows,
      },
    };
  }
  const parents = new Set(
    sections.flatMap((s) =>
      s.nesting?.parentKey == null ? [] : [s.nesting.parentKey],
    ),
  );
  const result: DataViewSection<TRow>[] = [];
  sections.forEach((section, s) => {
    const out = outs[s]!;
    const left = section.entries.length - out.length;
    if (left === 0) {
      // Its fold rows (if any) replaced their first member in place.
      result.push({ ...section, entries: out });
      return;
    }
    if (
      out.length === 0 &&
      section.paging === undefined &&
      (section.key === null || !parents.has(section.key))
    ) {
      return;
    }
    const unloaded = section.count.n - section.entries.length;
    result.push({
      ...section,
      count:
        unloaded > 0
          ? atLeastCount(out.length)
          : { kind: section.count.kind, n: out.length },
      entries: out,
    });
  });
  return result;
}
