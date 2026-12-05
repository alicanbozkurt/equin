/**
 * The locale every app database is created with, declared once: Postgres's
 * BUILTIN provider, locale `C` (PostgreSQL 17+).
 *
 * - **Order:** byte order — what the live layer's paging, key comparisons and
 *   in-memory merges assume (`network/live`'s `key-order`, the filter's
 *   `compareScalars`), and the fast path (memcmp, abbreviated keys). A text
 *   sort under libc `en_US.UTF-8` measured 4–14× slower on main
 *   (task-1796304918-h35uck).
 * - **Character semantics:** `C`'s — `lower()` / `ILIKE` fold A–Z only, which
 *   is what the filter's in-memory twin does (`asciiLower`, pinned by the
 *   filter's parity test). `C.UTF-8` would fold `É` → `é` in SQL and not in
 *   memory, so it is not the default; Unicode case folding is a change made on
 *   both sides at once.
 * - **Stable:** the builtin provider is Postgres's own code, versioned with
 *   Postgres. A libc or ICU language locale changes with the OS, and an OS
 *   update that changes its order silently corrupts every text index built
 *   under it.
 *
 * The libc locale (`LC_COLLATE` / `LC_CTYPE`) is `C` too, present on every OS:
 * what still asks libc (full-text search's parser on PG 18) sees the same `C`.
 *
 * Human-language order (accents beside their letter, case-insensitive) is never
 * the database default: a query that shows text to people in that order says
 * so itself (`COLLATE "und-x-icu"`), or the app sorts.
 *
 * Every database a creator makes states this — never the template's default,
 * which a system Postgres sets to the OS locale it was installed under. Main's
 * database was imported from one on `en_US.UTF-8` (2026-05) and kept it until
 * D40 (dec-1796305243-hjo6ik).
 */
export const DATABASE_LOCALE = {
  provider: "builtin",
  builtinLocale: "C",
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
 * Whether a database's default collation has `C` semantics: builtin `C` (the
 * declaration), or libc `C` / `POSIX` — what every database made before the
 * declaration has, and which Postgres documents as behaving identically. Any
 * other (a libc or ICU language locale, builtin `C.UTF-8`) sorts or folds text
 * in a way the live layer does not expect.
 */
export function hasCSemantics(c: DatabaseCollation): boolean {
  if (c.provider === "b") return c.locale === DATABASE_LOCALE.builtinLocale;
  if (c.provider === "c") return c.collate === "C" || c.collate === "POSIX";
  return false;
}

export function describeDatabaseCollation(c: DatabaseCollation): string {
  const provider =
    c.provider === "b" ? "builtin" : c.provider === "i" ? "icu" : "libc";
  return `${provider} ${c.locale ?? c.collate}`;
}
