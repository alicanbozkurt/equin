import { PG_LOWER_RUNS } from "./case-fold-table";

// Case-insensitive matching, defined ONCE: Postgres's `lower()` under its
// builtin `C.UTF-8` collation (`pg_c_utf8`) — the Unicode simple lowercase
// mapping, one code point to one code point, no context (a final `Σ` is `σ`).
//
// - **SQL** states the collation on every fold (`eqCi`, `contains`:
//   `lower(x COLLATE "pg_c_utf8")`), so the answer never depends on the
//   database's default — a libc `en_US`, a builtin `C` or PGlite's `C`, which
//   each fold differently.
// - **Memory** applies the same mapping, generated FROM Postgres
//   (`case-fold-table.ts`, by `scripts/gen-case-fold-table.ts`): never a
//   re-implementation such as JS `toLowerCase` (full mappings: `İ` → `i̇`,
//   context: final sigma) or an A–Z-only fold.
// - **Checked over every code point** against the running cluster by the
//   parity suite (`server/internal/parity.test.ts`): a Postgres upgrade that
//   moves its Unicode tables fails there, naming the regeneration.

/** The collation every case-insensitive op folds under, stated in its SQL. */
export const FOLD_COLLATION = "pg_c_utf8";

/**
 * Run-length form of a code point → lowercase map: `[start, count, stride,
 * delta]` per run, flattened — run `i` maps `start + k·stride` to itself plus
 * `delta`, for `k < count`.
 */
export type FoldRuns = readonly number[];

/** Encodes a sparse code point map (ascending keys) as {@link FoldRuns}. */
export function foldRunsOf(map: ReadonlyMap<number, number>): number[] {
  const cps = [...map.keys()].sort((a, b) => a - b);
  const runs: number[] = [];
  let i = 0;
  while (i < cps.length) {
    const start = cps[i]!;
    const delta = map.get(start)! - start;
    let count = 1;
    let stride = 1;
    if (i + 1 < cps.length && map.get(cps[i + 1]!)! - cps[i + 1]! === delta) {
      stride = cps[i + 1]! - start;
      while (
        i + count < cps.length &&
        cps[i + count]! === start + count * stride &&
        map.get(cps[i + count]!)! - cps[i + count]! === delta
      ) {
        count++;
      }
    }
    runs.push(start, count, stride, delta);
    i += count;
  }
  return runs;
}

/** Decodes {@link FoldRuns} back into the code point map. */
export function foldMapOf(runs: FoldRuns): Map<number, number> {
  if (runs.length % 4 !== 0) {
    throw new Error(`case-fold: ${runs.length} numbers is not whole runs`);
  }
  const map = new Map<number, number>();
  for (let r = 0; r < runs.length; r += 4) {
    const [start, count, stride, delta] = runs.slice(r, r + 4) as [
      number,
      number,
      number,
      number,
    ];
    for (let k = 0; k < count; k++) {
      const cp = start + k * stride;
      map.set(cp, cp + delta);
    }
  }
  return map;
}

let lowerMap: Map<number, number> | null = null;

/** The generated map, decoded once on first non-ASCII use. */
export function pgLowerMap(): ReadonlyMap<number, number> {
  lowerMap ??= foldMapOf(PG_LOWER_RUNS);
  return lowerMap;
}

const ASCII_ONLY = /^[\x00-\x7f]*$/;

/**
 * `lower(s COLLATE "pg_c_utf8")`, in memory: what Postgres answers for the same
 * string, code point by code point.
 */
export function foldCase(s: string): string {
  // ASCII has no other mapping than A–Z, which JS lowercases exactly.
  if (ASCII_ONLY.test(s)) return s.toLowerCase();
  const map = pgLowerMap();
  let out = "";
  for (const ch of s) {
    const lower = map.get(ch.codePointAt(0)!);
    out += lower === undefined ? ch : String.fromCodePoint(lower);
  }
  return out;
}
