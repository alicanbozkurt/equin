import { describe, expect, test } from "bun:test";
import {
  isNoReplyAddress,
  orgDomain,
  repliesGoElsewhere,
} from "./participants";

const p = (name: string | null, address: string) => ({ name, address });
const tom = p("Tom Becker", "tom@equin.dev");

describe("orgDomain", () => {
  test("last two labels, three under a shared second level", () => {
    expect(orgDomain("reply+x@reply.github.com")).toBe("github.com");
    expect(orgDomain("a@mail.example.co.uk")).toBe("example.co.uk");
    expect(orgDomain("a@Example.FR")).toBe("example.fr");
  });
});

describe("repliesGoElsewhere", () => {
  test("replies to the sender: nothing to say", () => {
    expect(
      repliesGoElsewhere({ from: tom, replyTo: [p(null, "TOM@equin.dev")] }),
    ).toBeNull();
    expect(repliesGoElsewhere({ from: tom, replyTo: [] })).toBeNull();
  });
  test("a desk on the sender's own organisation", () => {
    expect(
      repliesGoElsewhere({
        from: p("Linear", "notifications@linear.app"),
        replyTo: [p(null, "support+4821@linear.app")],
      }),
    ).toEqual({ to: [p(null, "support+4821@linear.app")], otherOrg: false });
  });
  test("another organisation", () => {
    expect(
      repliesGoElsewhere({
        from: p("EDF", "service-client@edf.fr"),
        replyTo: [p(null, "edf.recouvrement@gmail.com")],
      })?.otherOrg,
    ).toBe(true);
  });
});

describe("isNoReplyAddress", () => {
  test("an automated sender's own address", () => {
    for (const a of [
      "no-reply@chess.com",
      "noreply+abc@github.com",
      "do-not-reply@bank.fr",
      "DoNotReply@x.io",
      "mailer-daemon@googlemail.com",
      "bounces.123@list.org",
    ])
      expect(isNoReplyAddress(a)).toBe(true);
  });
  test("a person, a desk, a notifications address that takes replies", () => {
    for (const a of [
      "tom@equin.dev",
      "support+4821@linear.app",
      "notifications@linear.app",
      "noreplyhero@x.io",
    ])
      expect(isNoReplyAddress(a)).toBe(false);
  });
});
