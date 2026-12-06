/**
 * The locale every app database is created with, declared once: Postgres's
 * BUILTIN provider, locale `C.UTF-8` (PostgreSQL 17+), decision D40
 * (dec-1796305243-hjo6ik).
 *
 * - **Order:** code point (byte order in UTF-8) — what the live layer's
 *   paging, key comparisons and in-memory merges assume (`network/live`'s
 *   `key-order`, the filter's `compareScalars`), and the fast path (memcmp,
 *   abbreviated keys). A text sort under libc `en_US.UTF-8` measured 4–14×
 *   slower on main (task-1796304918-h35uck).
 * - **Character semantics:** Unicode — `lower()`, `upper()`, `[[:alpha:]]`
 *   know `É` from `é`. The live filter's case-insensitive ops do not depend
 *   on it: they state their collation (`pg_c_utf8`, this same locale) and
 *   fold in memory with a table generated from Postgres's own `lower()`
 *   (`network/live/filter`'s `case-fold.ts`, checked over every code point).
 * - **Stable:** the builtin provider is Postgres's own code, versioned with
 *   Postgres. A libc or ICU language locale changes with the OS, and an OS
 *   update that changes its order silently corrupts every text index built
 *   under it. `C.UTF-8`'s order never changes; its case mapping moves only
 *   with Postgres's Unicode version (the filter's parity suite names it).
 *
 * The libc locale (`LC_COLLATE` / `LC_CTYPE`) is `C`, present on every OS.
 * Full-text search does NOT read it on PG 18: `to_tsvector` lowercases by the
 * default collation's provider, so under `C.UTF-8` `École` indexes as `école`
 * (under builtin or libc `C`, as `École`) — `search_documents.tsv` is a
 * generated column, recomputed by a fork or a relocale.
 *
 * Human-language order (accents beside their letter, case-insensitive) is never
 * the database default: a query that shows text to people in that order says
 * so itself (task-1796484729-x91x85).
 *
 * Every database a creator makes states this — never the template's default,
 * which a system Postgres sets to the OS locale it was installed under. Main's
 * database was imported from one on `en_US.UTF-8` (2026-05) and kept it until
 * D40.
 */
export const DATABASE_LOCALE = {
  provider: "builtin",
  builtinLocale: "C.UTF-8",
  libcLocale: "C",
} as const;

/**
 * `CREATE DATABASE` for an app database, its locale stated. `template0`
 * because Postgres refuses a locale provider other than the template's for any
 * other template (template1 of a cluster initdb'd before this declaration is
 * libc). `name` must already be checked safe to quote by the caller.
 */
export function createDatabaseSql(name: string): string {
  return (
    `CREATE DATABASE "${name}" TEMPLATE template0 ENCODING 'UTF8' ` +
    `LOCALE '${DATABASE_LOCALE.libcLocale}' ` +
    `LOCALE_PROVIDER ${DATABASE_LOCALE.provider} ` +
    `BUILTIN_LOCALE '${DATABASE_LOCALE.builtinLocale}'`
  );
}

/** `initdb`'s flags for the same locale, so a new cluster's templates carry it too. */
export const INITDB_LOCALE_ARGS: readonly string[] = [
  "--encoding",
  "UTF8",
  "--locale",
  DATABASE_LOCALE.libcLocale,
  "--locale-provider",
  DATABASE_LOCALE.provider,
  "--builtin-locale",
  DATABASE_LOCALE.builtinLocale,
];

/** A database's default collation, as `pg_database` lists it. */
export type DatabaseCollation = {
  /** `datlocprovider`: `b` builtin, `c` libc, `i` ICU. */
  provider: string;
  /** `datcollate`: the libc collation. */
  collate: string;
  /** `datlocale`: the builtin or ICU locale, null for libc. */
  locale: string | null;
};

/** Reads `DatabaseCollation` for the current database. */
export const CURRENT_DATABASE_COLLATION_SQL =
  "SELECT datlocprovider AS provider, datcollate AS collate, datlocale AS locale " +
  "FROM pg_database WHERE datname = current_database()";

/**
 * Whether a database's default collation orders text by code point — what the
 * live layer's SQL and in-memory orders must agree on: builtin `C.UTF-8` (the
 * declaration), builtin `C`, or libc `C` / `POSIX` (every database made before
 * D40 — worktree forks, the test pool: Postgres documents them as ordering the
 * same). A libc or ICU language locale orders differently.
 *
 * Case folding is not asked: no live read depends on the database's (the
 * filter states its collation), so a builtin `C` database answers every live
 * read as a `C.UTF-8` one does.
 */
export function sortsByCodePoint(c: DatabaseCollation): boolean {
  if (c.provider === "b") return c.locale === "C.UTF-8" || c.locale === "C";
  if (c.provider === "c") return c.collate === "C" || c.collate === "POSIX";
  return false;
}

export function describeDatabaseCollation(c: DatabaseCollation): string {
  const provider =
    c.provider === "b" ? "builtin" : c.provider === "i" ? "icu" : "libc";
  return `${provider} ${c.locale ?? c.collate}`;
}
