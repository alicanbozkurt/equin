import { describe, expect, test } from "bun:test";
import { defineMirrorSet } from "@plugins/database/plugins/table-mirror/plugins/source/server";
import "./mirror";
import { visitorGuardSalt } from "./tables";

// The salt makes a visitor's hash reproducible from their IP: it must never
// leave the box.
describe("visitor_guard_salt", () => {
  test("listing the salt table in a mirror set throws", () => {
    expect(() =>
      defineMirrorSet({
        id: "visitor_guard_salt_probe",
        tables: [visitorGuardSalt],
      }),
    ).toThrow(/never|NeverMirrored/i);
  });
});
