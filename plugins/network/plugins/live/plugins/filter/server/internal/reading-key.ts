import { sql, type SQL } from "drizzle-orm";
import {
  READING_DROPPED_MARKS,
  READING_FOLD_COLLATION,
} from "@plugins/network/plugins/live/plugins/filter/core";

/**
 * The reading-order key of a text expression, in SQL — what `readingKey`
 * (`core/internal/reading-order.ts`, where the definition and its rationale
 * live) answers in memory. ASCII text skips the decomposition: it has none.
 * Immutable (every function in it is), so an expression index can hold it.
 */
export function readingKeySql(target: SQL): SQL {
  const fold = sql.raw(`COLLATE "${READING_FOLD_COLLATION}"`);
  const marks = sql.raw(`'[${READING_DROPPED_MARKS}]'`);
  // ASCII ⇔ one byte per character in UTF-8: cheaper than a regex test
  // (measured: 1.7 ms of a 10.7k-row sort's ~8 ms, against 0.6 ms).
  return sql`lower((CASE WHEN octet_length(${target}) = length(${target}) THEN ${target} ELSE regexp_replace(normalize(${target}, NFD), ${marks}, '', 'g') END) ${fold})`;
}
