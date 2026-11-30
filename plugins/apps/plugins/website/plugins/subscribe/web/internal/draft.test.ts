import { describe, expect, test } from "bun:test";
import { canSubscribe, phaseAfter, subscribeBody } from "./draft";

const WHERE = { host: "equin.ai", page: "/about" };

describe("canSubscribe", () => {
  test("only a valid address", () => {
    expect(canSubscribe("")).toBe(false);
    expect(canSubscribe("ada@")).toBe(false);
    expect(canSubscribe("ada@example.com")).toBe(true);
    expect(canSubscribe("  ada@example.com ")).toBe(true);
  });
});

describe("subscribeBody", () => {
  test("trims the address, rounds and clamps the wait", () => {
    const body = (elapsedMs: number) =>
      subscribeBody({
        email: " ada@example.com ",
        source: "footer",
        honeypot: "",
        elapsedMs,
        where: WHERE,
      });
    expect(body(4200.6)).toEqual({
      email: "ada@example.com",
      source: "footer",
      honeypot: "",
      elapsedMs: 4201,
      host: "equin.ai",
      page: "/about",
    });
    expect(body(-5).elapsedMs).toBe(0);
    expect(body(5 * 24 * 60 * 60 * 1000).elapsedMs).toBe(24 * 60 * 60 * 1000);
  });
});

describe("phaseAfter", () => {
  test("subscribed thanks the address; rate-limited keeps the field", () => {
    expect(phaseAfter({ kind: "subscribed" }, "a@b.co")).toEqual({
      kind: "subscribed",
      email: "a@b.co",
    });
    expect(
      phaseAfter({ kind: "rate-limited", retryAfterS: 90 }, "a@b.co"),
    ).toEqual({
      kind: "field",
      notice: { kind: "rate-limited", retryAfterS: 90 },
    });
  });
});
