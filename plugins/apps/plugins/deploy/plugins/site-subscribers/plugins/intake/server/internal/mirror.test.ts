import { describe, expect, test } from "bun:test";
import { siteSubscribersMirror } from "./mirror";

// The salted IP hash and the unsubscribe token never leave the box: the hash
// is reproducible from an IP, the token lets anyone unsubscribe the address.
describe("the site_subscribers mirror set", () => {
  test("mirrors site_subscribers without ip_hash and unsubscribe_token", () => {
    expect(siteSubscribersMirror.tables.map((t) => t.name)).toEqual([
      "site_subscribers",
    ]);
    const [table] = siteSubscribersMirror.tables;
    expect([...table!.omit].sort()).toEqual(["ip_hash", "unsubscribe_token"]);
    expect(table!.columns).not.toContain("ip_hash");
    expect(table!.columns).not.toContain("unsubscribe_token");
    expect(table!.columns).toContain("email");
    expect(table!.columns).toContain("unsubscribed_at");
  });
});
