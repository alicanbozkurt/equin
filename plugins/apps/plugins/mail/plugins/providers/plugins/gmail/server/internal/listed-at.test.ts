import { describe, expect, test } from "bun:test";
import { messageId } from "@plugins/apps/plugins/mail/plugins/provider/core";
import { gmailListedAt } from "./listed-at";

const at = (id: string) =>
  gmailListedAt({ id: messageId(id), date: new Date(0) }).toISOString();

describe("gmailListedAt", () => {
  test("reads the receipt time from the id, not the message's date", () => {
    // Delivered at once: the id's time is its internalDate (17:10:59).
    expect(at("1a0d46626bb9e423")).toBe("2026-09-24T17:10:59.515Z");
    // Dated Sep 24 13:20:23, delivered by its list server 12 h later.
    expect(at("1a0d626fbb2601da")).toBe("2026-09-25T01:21:14.162Z");
  });

  test("an id that is not Gmail's hex id is refused", () => {
    expect(() => at("thread-1a0d")).toThrow(/not Gmail's 64-bit hex id/);
    expect(() => at("1a0d46626bb9e4231")).toThrow(/not Gmail's/);
  });
});
