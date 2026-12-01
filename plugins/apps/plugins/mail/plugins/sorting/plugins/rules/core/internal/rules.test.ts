import { describe, expect, test } from "bun:test";
import { MAIL_BUNDLES } from "@plugins/apps/plugins/mail/plugins/sorting/core";
import { MAIL_BUILT_IN_RULES } from "./rules";

describe("built-in sorting rules", () => {
  test("ids are unique and every rule names a built-in bundle", () => {
    const ids = MAIL_BUILT_IN_RULES.map((r) => r.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const r of MAIL_BUILT_IN_RULES)
      expect(MAIL_BUNDLES.map((b) => b.id)).toContain(r.bundle);
  });
  test("no two rules claim the same domain or address", () => {
    const seen = new Map<string, string>();
    for (const r of MAIL_BUILT_IN_RULES) {
      for (const k of [
        ...(r.match.fromDomain ?? []),
        ...(r.match.fromAddress ?? []),
      ]) {
        expect(seen.get(k.toLowerCase())).toBeUndefined();
        seen.set(k.toLowerCase(), r.id);
      }
    }
  });
});
