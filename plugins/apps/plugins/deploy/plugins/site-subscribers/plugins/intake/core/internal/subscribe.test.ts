import { describe, expect, test } from "bun:test";
import { MAX_SUBSCRIBER_EMAIL_LENGTH, SubscribeBodySchema } from "./subscribe";

const VALID = {
  email: "visitor@example.com",
  source: "footer",
  honeypot: "",
  elapsedMs: 5000,
  host: "equin.ai",
  page: "/",
};

const parses = (over: Record<string, unknown>) =>
  SubscribeBodySchema.safeParse({ ...VALID, ...over }).success;

describe("SubscribeBodySchema", () => {
  test("the address is trimmed and lower-cased, the page's query dropped", () => {
    expect(
      SubscribeBodySchema.parse({
        ...VALID,
        email: "  Visitor@Example.COM ",
        page: "/a?b=c",
      }),
    ).toMatchObject({ email: "visitor@example.com", page: "/a" });
  });

  test("the address is a valid email of at most 254 characters", () => {
    expect(parses({ email: "not an email" })).toBe(false);
    expect(parses({ email: "" })).toBe(false);
    const long = `${"a".repeat(MAX_SUBSCRIBER_EMAIL_LENGTH - "@example.com".length + 1)}@example.com`;
    expect(parses({ email: long })).toBe(false);
  });

  test("the source is footer, home or contact", () => {
    for (const source of ["footer", "home", "contact"]) {
      expect(parses({ source })).toBe(true);
    }
    expect(parses({ source: "sidebar" })).toBe(false);
  });

  test("elapsedMs is a non-negative integer, at most a day", () => {
    expect(parses({ elapsedMs: -1 })).toBe(false);
    expect(parses({ elapsedMs: 1.5 })).toBe(false);
    expect(parses({ elapsedMs: 86_400_001 })).toBe(false);
  });

  test("unknown fields and a missing honeypot are refused", () => {
    expect(parses({ ip: "1.2.3.4" })).toBe(false);
    const { honeypot: _, ...noHoneypot } = VALID;
    expect(SubscribeBodySchema.safeParse(noHoneypot).success).toBe(false);
  });
});
