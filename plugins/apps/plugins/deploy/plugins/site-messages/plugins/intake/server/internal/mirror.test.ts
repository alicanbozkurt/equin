import { describe, expect, test } from "bun:test";
import { siteMailSendsMirror, siteMessagesMirror } from "./mirror";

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

  test("site_mail_sends is its own set, mirrored whole", () => {
    expect(siteMailSendsMirror.tables.map((t) => t.name)).toEqual([
      "site_mail_sends",
    ]);
    expect(siteMailSendsMirror.tables[0]!.columns).toContain("delivery");
  });
});
