import { describe, expect, test } from "bun:test";
import { getTableName } from "drizzle-orm";
import { defineMirrorSet } from "@plugins/database/plugins/table-mirror/plugins/source/server";
import { analyticsMirror } from "./mirror";
import {
  analyticsDaily,
  analyticsSalts,
  analyticsVisitMembers,
  analyticsVisitorLinks,
  analyticsVisitsChangedDays,
} from "./tables";

// The salts and the visitor links make a visitor's hash reproducible from
// their IP: they must never leave the box.
describe("the analytics mirror set", () => {
  test("mirrors the visits, hits, rollups and changed days — never the salts or the visitor links", () => {
    expect(analyticsMirror.tables.map((t) => t.name).sort()).toEqual([
      "analytics_daily",
      "analytics_hits",
      "analytics_visit_members",
      "analytics_visits",
      "analytics_visits_changed_days",
    ]);
  });

  // Compensates for: table-mirror applies a source transaction across pages,
  // in table-name order, so a copy can hold part of a rollup (follow-up to
  // apply one transaction atomically). Ordered last, a rollup's delete of its
  // day's changed row lands after the totals and memberships it settles.
  test("the changed-days table streams after the rollup tables it settles", () => {
    const changed = getTableName(analyticsVisitsChangedDays);
    for (const table of [analyticsDaily, analyticsVisitMembers]) {
      const name = getTableName(table);
      // Code point order (the C collations) and a linguistic one alike.
      expect(changed > name).toBe(true);
      expect(changed.localeCompare(name, "en-US")).toBe(1);
    }
  });

  test("listing a salt table in a set throws", () => {
    expect(() =>
      defineMirrorSet({
        id: "analytics_salts_probe",
        tables: [analyticsSalts],
      }),
    ).toThrow(/never|NeverMirrored/i);
    expect(() =>
      defineMirrorSet({
        id: "analytics_links_probe",
        tables: [analyticsVisitorLinks],
      }),
    ).toThrow(/never|NeverMirrored/i);
  });
});
