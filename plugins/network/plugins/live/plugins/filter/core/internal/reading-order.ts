import { FOLD_COLLATION, foldCase } from "./case-fold";

// Reading order — text sorted as people read it, defined ONCE as a KEY whose
// code-point order is that order: the text decomposed (NFD), its combining
// diacritical marks (U+0300–U+036F) dropped, then lowercased under the fold
// collation. So `apple` < `École` < `Zebra`: case and accents no longer split a
// letter's words, and `É` sorts beside `E`, not after `z`.
//
// Why a key, not a collation (`COLLATE "und-x-icu"`): every live order is cut
// and compared by code point — the keyset seek, a `$key` part, a cut operand,
// the in-memory merges (`network/live`'s `key-order`, `compareScalars`). A
// collation changes the SQL ORDER BY only; a key is ordered by code point
// everywhere, so the database, the server's JS and the browser cannot
// disagree about where a row lies. ICU's order would also need an in-memory
// twin, and Postgres's libicu and the JS engine's ICU are different versions.
//
// - **SQL** (`server`'s `readingKeySql`):
//   `lower(regexp_replace(normalize(x, NFD), '[\u0300-\u036f]', '', 'g') COLLATE "pg_c_utf8")`,
//   with an ASCII fast path (`lower` alone: nothing to decompose). Measured on
//   main's 10.7k task titles (2026-12-06), a top-100 sort: ~1–2 ms by code
//   point, ~6.5 ms by this key — the key is computed per row (a sort by it
//   cannot use a plain index on the column); main's other reading-ordered
//   lists (278 pages, 66 songs, 16 labels, 9 roles) cost < 0.1 ms more.
// - **Memory**: `readingKey` — the same steps; `foldCase` is Postgres's own
//   `lower()` table, and NFD is canonical decomposition, which Unicode never
//   changes for an assigned character (its stability policy).
// - **Checked over every code point and against strings with combining
//   sequences** by the parity suite (`server/internal/parity.test.ts`).
//
// Equal keys (`Apple`, `apple`) are ordered by the row's id, as any tie.

/** The marks reading order drops after decomposition: Combining Diacritical Marks. */
export const READING_DROPPED_MARKS = "\\u0300-\\u036f";

const DROPPED = new RegExp(`[${READING_DROPPED_MARKS}]`, "g");
const ASCII_ONLY = /^[\x00-\x7f]*$/;

/** The reading-order key of `s`: what `readingKeySql` answers for the same text. */
export function readingKey(s: string): string {
  if (ASCII_ONLY.test(s)) return s.toLowerCase();
  return foldCase(s.normalize("NFD").replace(DROPPED, ""));
}

/** The collation the key lowercases under (stated in its SQL). */
export const READING_FOLD_COLLATION = FOLD_COLLATION;

/** How a text sort key orders: by code point (the default), or as people read it. */
export type TextOrder = "code-point" | "reading";
