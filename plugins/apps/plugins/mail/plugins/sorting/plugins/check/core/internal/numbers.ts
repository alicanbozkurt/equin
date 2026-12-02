import { z } from "zod";
import { cappedList } from "@plugins/packages/plugins/list-bound/core";
import {
  bundleFolds,
  MAIL_BUNDLE_IDS,
  MAIL_SORT_BY,
} from "@plugins/apps/plugins/mail/plugins/sorting/core";

// The sorting check's numbers (Mail v2 design §5), from the answers alone:
// pure, so the view, the replay and the tests compute them one way.

/** One checked message: what the sorter said, and what the user says is right. */
export type CheckedSort = {
  sortBundle: string;
  sortNeeds: boolean;
  sortBy: string;
  hasFact: boolean;
  bundle: string;
  needs: boolean;
  /** Null: no fact to judge. */
  factOk: boolean | null;
};

/** The targets the Inbox's bundles wait on (design §5). */
export const CHECK_TARGETS = {
  /**
   * Of the mail that needs the user, at most 5% hidden in a bundle: shown
   * as needing them, or in a bundle that does not fold (Direct: its own row).
   */
  needsRecall: 0.95,
  /** Of the mail shown as needing them, at least 85% really does. */
  needsPrecision: 0.85,
  bundleAccuracy: 0.9,
  factExact: 0.95,
} as const;
export type CheckTargetId = keyof typeof CHECK_TARGETS;

const Ratio = z.object({
  /** How many counted. */
  n: z.number().int(),
  /** Of how many (0: nothing to count — the ratio is unknown, never 0 or 1). */
  of: z.number().int(),
});
export type Ratio = z.infer<typeof Ratio>;

export const CheckNumbersSchema = z.object({
  checked: z.number().int(),
  needsRecall: Ratio,
  needsPrecision: Ratio,
  bundleAccuracy: Ratio,
  factExact: Ratio,
  perBundle: cappedList(
    z.object({
      bundle: z.enum(MAIL_BUNDLE_IDS),
      precision: Ratio,
      recall: Ratio,
    }),
    { max: MAIL_BUNDLE_IDS.length },
  ),
  perBy: cappedList(
    z.object({
      by: z.enum(MAIL_SORT_BY),
      bundleAccuracy: Ratio,
      needsRecall: Ratio,
      /** Shown as needing the user but does not. */
      needsWrong: z.number().int(),
      factExact: Ratio,
    }),
    { max: MAIL_SORT_BY.length },
  ),
});
export type CheckNumbers = z.infer<typeof CheckNumbersSchema>;

function ratio(
  rows: readonly CheckedSort[],
  of: (r: CheckedSort) => boolean,
  n: (r: CheckedSort) => boolean,
): Ratio {
  const base = rows.filter(of);
  return { n: base.filter(n).length, of: base.length };
}

/** The share a ratio gives; null when nothing was counted. */
export function share(r: Ratio): number | null {
  return r.of === 0 ? null : r.n / r.of;
}

/** Whether a ratio meets its target: unknown (null) while nothing was counted. */
export function meets(r: Ratio, id: CheckTargetId): boolean | null {
  const s = share(r);
  return s === null ? null : s >= CHECK_TARGETS[id];
}

/** Whether the sort leaves the message its own Inbox row (not hidden in a bundle). */
const shown = (r: CheckedSort) => r.sortNeeds || !bundleFolds(r.sortBundle);

export function checkNumbers(rows: readonly CheckedSort[]): CheckNumbers {
  const needsRecall = ratio(rows, (r) => r.needs, shown);
  const needsPrecision = ratio(
    rows,
    (r) => r.sortNeeds,
    (r) => r.needs,
  );
  const bundleAccuracy = ratio(
    rows,
    () => true,
    (r) => r.sortBundle === r.bundle,
  );
  const factExact = ratio(
    rows,
    (r) => r.factOk !== null,
    (r) => r.factOk === true,
  );
  const perBundle = MAIL_BUNDLE_IDS.map((bundle) => ({
    bundle,
    precision: ratio(
      rows,
      (r) => r.sortBundle === bundle,
      (r) => r.bundle === bundle,
    ),
    recall: ratio(
      rows,
      (r) => r.bundle === bundle,
      (r) => r.sortBundle === bundle,
    ),
  })).filter((b) => b.precision.of + b.recall.of > 0);
  const perBy = MAIL_SORT_BY.map((by) => {
    const of = rows.filter((r) => r.sortBy === by);
    return {
      by,
      bundleAccuracy: ratio(
        of,
        () => true,
        (r) => r.sortBundle === r.bundle,
      ),
      needsRecall: ratio(of, (r) => r.needs, shown),
      needsWrong: of.filter((r) => r.sortNeeds && !r.needs).length,
      factExact: ratio(
        of,
        (r) => r.factOk !== null,
        (r) => r.factOk === true,
      ),
    };
  }).filter((b) => b.bundleAccuracy.of > 0);
  return {
    checked: rows.length,
    needsRecall,
    needsPrecision,
    bundleAccuracy,
    factExact,
    perBundle,
    perBy,
  };
}

/** The numbers as plain text (the replay script prints it; one line per measure). */
export function numbersText(n: CheckNumbers): string {
  const pct = (r: Ratio) => {
    const s = share(r);
    return s === null ? "—" : `${Math.round(s * 1000) / 10}% (${r.n}/${r.of})`;
  };
  const mark = (r: Ratio, id: CheckTargetId) => {
    const m = meets(r, id);
    return m === null
      ? ""
      : m
        ? "  ✓"
        : `  ✗ target ${CHECK_TARGETS[id] * 100}%`;
  };
  const lines = [
    `checked: ${n.checked}`,
    `needs you, recall (not hidden): ${pct(n.needsRecall)}${mark(n.needsRecall, "needsRecall")}`,
    `needs you, precision:           ${pct(n.needsPrecision)}${mark(n.needsPrecision, "needsPrecision")}`,
    `bundle accuracy:                ${pct(n.bundleAccuracy)}${mark(n.bundleAccuracy, "bundleAccuracy")}`,
    `facts exactly right:            ${pct(n.factExact)}${mark(n.factExact, "factExact")}`,
    "per bundle (precision / recall):",
    ...n.perBundle.map(
      (b) => `  ${b.bundle.padEnd(12)} ${pct(b.precision)} / ${pct(b.recall)}`,
    ),
    "per decider (bundle accuracy / needs-you recall / wrongly needs you / facts):",
    ...n.perBy.map(
      (b) =>
        `  ${b.by.padEnd(6)} ${pct(b.bundleAccuracy)} / ${pct(b.needsRecall)} / ${b.needsWrong} / ${pct(b.factExact)}`,
    ),
  ];
  return lines.join("\n");
}
