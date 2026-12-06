import { describe, expect, test } from "bun:test";
import {
  createDatabaseSql,
  INITDB_LOCALE_ARGS,
  sortsByCodePoint,
} from "./database-locale";

describe("database locale", () => {
  test("CREATE DATABASE states the builtin C.UTF-8 locale from template0", () => {
    expect(createDatabaseSql("att-1")).toBe(
      `CREATE DATABASE "att-1" TEMPLATE template0 ENCODING 'UTF8' LOCALE 'C' LOCALE_PROVIDER builtin BUILTIN_LOCALE 'C.UTF-8'`,
    );
  });

  test("initdb gets the same locale", () => {
    expect(INITDB_LOCALE_ARGS.join(" ")).toBe(
      "--encoding UTF8 --locale C --locale-provider builtin --builtin-locale C.UTF-8",
    );
  });

  test("code-point order: builtin C.UTF-8 / C and libc C / POSIX; never a language locale", () => {
    const sorts = (provider: string, collate: string, locale: string | null) =>
      sortsByCodePoint({ provider, collate, locale });
    expect(sorts("b", "C", "C.UTF-8")).toBe(true);
    expect(sorts("b", "C", "C")).toBe(true);
    expect(sorts("c", "C", null)).toBe(true);
    expect(sorts("c", "POSIX", null)).toBe(true);
    expect(sorts("c", "en_US.UTF-8", null)).toBe(false);
    expect(sorts("b", "C", "PG_UNICODE_FAST")).toBe(false);
    expect(sorts("i", "C", "und")).toBe(false);
  });
});
