import { describe, expect, test } from "bun:test";
import {
  EMPTY_DRAFT,
  canSend,
  messageBody,
  phaseAfter,
  subscribeBodyFor,
  updatesAfter,
} from "./draft";

describe("canSend", () => {
  test("needs a message and a valid address", () => {
    expect(canSend(EMPTY_DRAFT)).toBe(false);
    expect(canSend({ ...EMPTY_DRAFT, message: "hi" })).toBe(false);
    expect(canSend({ ...EMPTY_DRAFT, message: "hi", email: "nope" })).toBe(
      false,
    );
    expect(canSend({ ...EMPTY_DRAFT, message: "   ", email: "a@b.co" })).toBe(
      false,
    );
    expect(canSend({ ...EMPTY_DRAFT, message: "hi", email: " a@b.co " })).toBe(
      true,
    );
  });
});

describe("messageBody", () => {
  test("trims, rounds the elapsed time and takes the page it was sent from", () => {
    expect(
      messageBody(
        { message: " hi ", email: " a@b.co ", honeypot: "" },
        4321.7,
        { host: "equin.ai", page: "/" },
      ),
    ).toEqual({
      message: "hi",
      replyTo: "a@b.co",
      honeypot: "",
      elapsedMs: 4322,
      host: "equin.ai",
      page: "/",
    });
  });
});

describe("phaseAfter", () => {
  test("sent thanks the address; rate-limited keeps composing with a notice", () => {
    expect(phaseAfter({ kind: "sent" }, "a@b.co")).toEqual({
      kind: "sent",
      replyTo: "a@b.co",
    });
    expect(
      phaseAfter({ kind: "rate-limited", retryAfterS: 90 }, "a@b.co"),
    ).toEqual({
      kind: "compose",
      notice: { kind: "rate-limited", retryAfterS: 90 },
    });
  });
});

describe("the product-updates signup after a message", () => {
  test("is the reply address with the message's own signals and page", () => {
    expect(
      subscribeBodyFor({
        message: "hi",
        replyTo: "ada@example.com",
        honeypot: "",
        elapsedMs: 9000,
        host: "equin.ai",
        page: "/about",
      }),
    ).toEqual({
      email: "ada@example.com",
      source: "contact",
      honeypot: "",
      elapsedMs: 9000,
      host: "equin.ai",
      page: "/about",
    });
  });

  test("a rate limit is a failure that names the wait and the sent message", () => {
    expect(updatesAfter({ kind: "subscribed" })).toEqual({
      kind: "subscribed",
    });
    const failed = updatesAfter({ kind: "rate-limited", retryAfterS: 420 });
    expect(failed.kind).toBe("failed");
    expect(failed.kind === "failed" && failed.message).toContain("7 minutes");
    expect(failed.kind === "failed" && failed.message).toContain(
      "Your message was sent",
    );
  });
});
