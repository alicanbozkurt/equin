import { z } from "zod";
import { defineMajorUpgradeFixup } from "@plugins/database/plugins/embedded/plugins/major-upgrade/core";

/**
 * After PostgreSQL 19, full-text search classifies characters by the
 * database's locale provider (19 release notes, "Migration to Version 19"):
 * a `tsvector` pg_upgrade carried over was computed by the old rules, and so
 * was the GIN index over it. `search_documents.tsv` is a STORED generated
 * column, so it is recomputed by re-setting its own expression
 * (`ALTER COLUMN … SET EXPRESSION`, read back from the catalog so it is never
 * restated here): Postgres rewrites the table, recomputing the column and
 * rebuilding every index on it — one statement, no row trigger fires (an
 * `UPDATE … SET title = title` would wake the change feed and touch every
 * row's `updated_at`). Idempotent; a database without the table (another
 * composition's, `postgres`) is skipped.
 */
export default defineMajorUpgradeFixup({
  id: "search.engine/tsv",
  crossing: 19,
  why: "PostgreSQL 19's full-text search classifies characters by the database's locale provider; stored tsvectors and their GIN index must be recomputed after pg_upgrade",
  async perDatabase(session) {
    const [row, ...more] = await session.rows(
      `SELECT pg_get_expr(d.adbin, d.adrelid) AS expr
         FROM pg_attrdef d
         JOIN pg_attribute a ON a.attrelid = d.adrelid AND a.attnum = d.adnum
        WHERE d.adrelid = to_regclass('public.search_documents')
          AND a.attname = 'tsv' AND a.attgenerated = 's'`,
      z.object({ expr: z.string() }),
    );
    if (more.length > 0)
      throw new Error("search_documents has two tsv columns");
    if (row === undefined) return;
    await session.execute(
      `ALTER TABLE public.search_documents ALTER COLUMN tsv SET EXPRESSION AS (${row.expr})`,
    );
  },
});
