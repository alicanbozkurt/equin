import { describe, expect, test } from "bun:test";
import { siteMessagesMirror } from "./mirror";

// The salted IP hash makes a visitor's hash reproducible from their IP (with
// visitor-guard's salt): it must never leave the box.
describe("the site_messages mirror set", () => {
  test("mirrors site_messages without ip_hash", () => {
    expect(siteMessagesMirror.tables.map((t) => t.name)).toEqual([
      "site_messages",
    ]);
    const [table] = siteMessagesMirror.tables;
    expect(table!.omit).toEqual(["ip_hash"]);
    expect(table!.columns).not.toContain("ip_hash");
    expect(table!.columns).toContain("message");
  });
});
