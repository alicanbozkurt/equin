import { z } from "zod";
import {
  queryRows,
  type SqlQueryable,
} from "@plugins/database/plugins/sql-rows/core";
import { FOLD_COLLATION } from "@plugins/network/plugins/live/plugins/filter/core";

// Reads Postgres's own lowercase mapping under the fold collation, over every
// code point — the source the in-memory fold table is generated from
// (`scripts/gen-case-fold-table.ts`) and checked against (`parity.test.ts`).

const SURROGATES = "cp NOT BETWEEN 55296 AND 57343";
const LOWER = `lower(chr(cp) COLLATE "${FOLD_COLLATION}")`;

/** Every code point whose `lower()` differs from itself, mapped to it. */
export async function readPgLowerMap(
  client: SqlQueryable,
): Promise<Map<number, number>> {
  const rows = await queryRows(client, {
    sql: `SELECT cp, ascii(${LOWER}) AS lower, length(${LOWER}) AS len
            FROM generate_series(1, 1114111) AS cp
           WHERE ${SURROGATES} AND ${LOWER} <> chr(cp)
           ORDER BY cp`,
    row: z.object({ cp: z.number(), lower: z.number(), len: z.number() }),
  });
  const map = new Map<number, number>();
  for (const row of rows) {
    // The fold is a code point → code point map only while Postgres's is the
    // simple mapping; a full mapping (one to many) needs another table shape.
    if (row.len !== 1) {
      throw new Error(
        `pg-lower: lower(U+${row.cp.toString(16).toUpperCase()}) under ${FOLD_COLLATION} is ${row.len} code points, not 1`,
      );
    }
    map.set(row.cp, row.lower);
  }
  return map;
}
