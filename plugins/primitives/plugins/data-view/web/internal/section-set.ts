import type { DataViewSection, DataViewSectionSet } from "../../core";
import type { FlatSourceView } from "./live-source";

/**
 * A section's WHOLE set (`DataViewSectionSet`), rows not loaded included:
 * named only over a live source's flat read whose sections are buckets of
 * the read's rows (never sections in row order, never server-declared ones,
 * which read their own) and whose bucket declares a span. `null` otherwise —
 * in memory a section's rows are its whole set already.
 */
export function sectionSetOf(
  section: DataViewSection<unknown>,
  read: FlatSourceView<unknown>["read"],
): DataViewSectionSet | null {
  if (read === null || read.groupColumn === null) return null;
  if (section.span === undefined) return null;
  return {
    where: read.where,
    column: read.groupColumn,
    from: section.span.from,
    to: section.span.to,
  };
}
