import { describe, expect, test } from "bun:test";
import { orgDomain, repliesGoElsewhere, toWhom } from "./recipients";

const me = "you@gmail.com";
const p = (name: string | null, address: string) => ({ name, address });
const tom = p("Tom Becker", "tom@equin.dev");
const sam = p("Sam Ortiz", "sam@ortiz.io");

describe("toWhom", () => {
  test("the account first, others by first name, the rest counted", () => {
    expect(
      toWhom(
        {
          to: [tom, p("Me", "YOU@gmail.com"), sam],
          cc: [p(null, "nora@lindqvist.se"), p("Léa Dubois", "lea@x.fr")],
        },
        me,
      ),
    ).toBe("to me, Tom, Sam +2");
  });
  test("only copied: cc me", () => {
    expect(toWhom({ to: [sam], cc: [p(null, me)] }, me)).toBe("to Sam · cc me");
    expect(toWhom({ to: [], cc: [p(null, me)] }, me)).toBe("cc me");
  });
  test("not named at all: the recipients, never bcc me", () => {
    expect(toWhom({ to: [p("Hugo Martin", "hugo@x.com")], cc: [] }, me)).toBe(
      "to Hugo",
    );
  });
  test("no recipient", () => {
    expect(toWhom({ to: [], cc: [] }, me)).toBe("no recipients listed");
  });
  test("account not known yet: nobody is me", () => {
    expect(toWhom({ to: [p(null, me)], cc: [] }, null)).toBe("to you");
  });
});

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
