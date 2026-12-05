import { describe, expect, test } from "bun:test";
import {
  createDatabaseSql,
  hasCSemantics,
  INITDB_LOCALE_ARGS,
} from "./database-locale";

describe("database locale", () => {
  test("CREATE DATABASE states the builtin C locale from template0", () => {
    expect(createDatabaseSql("att-1")).toBe(
      `CREATE DATABASE "att-1" TEMPLATE template0 ENCODING 'UTF8' LOCALE 'C' LOCALE_PROVIDER builtin BUILTIN_LOCALE 'C'`,
    );
  });

  test("initdb gets the same locale", () => {
    expect(INITDB_LOCALE_ARGS.join(" ")).toBe(
      "--encoding UTF8 --locale C --locale-provider builtin --builtin-locale C",
    );
  });

  test("C semantics: builtin C and libc C / POSIX; not a language locale, not C.UTF-8", () => {
    expect(hasCSemantics({ provider: "b", collate: "C", locale: "C" })).toBe(
      true,
    );
    expect(hasCSemantics({ provider: "c", collate: "C", locale: null })).toBe(
      true,
    );
    expect(
      hasCSemantics({ provider: "c", collate: "POSIX", locale: null }),
    ).toBe(true);
    expect(
      hasCSemantics({ provider: "c", collate: "en_US.UTF-8", locale: null }),
    ).toBe(false);
    expect(
      hasCSemantics({ provider: "b", collate: "C", locale: "C.UTF-8" }),
    ).toBe(false);
    expect(hasCSemantics({ provider: "i", collate: "C", locale: "und" })).toBe(
      false,
    );
  });
});
