import { describe, expect, test } from "bun:test";
import { siteMailSendIdKind } from "../../core";
import {
  ResendEventSchema,
  deliveryDetail,
  deliveryOfEventType,
  sendIdOfEvent,
  shouldApplyDelivery,
} from "./resend-events";

const event = (data: Record<string, unknown>, type = "email.bounced") =>
  ResendEventSchema.parse({
    type,
    created_at: "2026-12-01T10:00:00.000Z",
    data: { email_id: "e-1", to: ["hello@equin.ai"], ...data },
  });

describe("deliveryOfEventType", () => {
  test("maps Resend's delivery events, nothing else", () => {
    expect(deliveryOfEventType("email.delivered")).toBe("delivered");
    expect(deliveryOfEventType("email.delivery_delayed")).toBe("delayed");
    expect(deliveryOfEventType("email.suppressed")).toBe("suppressed");
    expect(deliveryOfEventType("email.sent")).toBeNull();
    expect(deliveryOfEventType("email.opened")).toBeNull();
    expect(deliveryOfEventType("toString")).toBeNull();
  });
});

describe("sendIdOfEvent", () => {
  const id = siteMailSendIdKind.mint();
  test("reads the equin_send tag, as an object or a list", () => {
    expect(sendIdOfEvent(event({ tags: { equin_send: id } }))).toBe(id);
    expect(
      sendIdOfEvent(event({ tags: [{ name: "equin_send", value: id }] })),
    ).toBe(id);
  });
  test("no tag, another tag or a value that is no send id is null", () => {
    expect(sendIdOfEvent(event({}))).toBeNull();
    expect(sendIdOfEvent(event({ tags: { category: "x" } }))).toBeNull();
    expect(
      sendIdOfEvent(event({ tags: { equin_send: "smsg-1-a" } })),
    ).toBeNull();
  });
});

describe("deliveryDetail", () => {
  test("a bounce says its kind, message and first diagnostic code on one line", () => {
    expect(
      deliveryDetail(
        "bounced",
        event({
          bounce: {
            type: "Permanent",
            subType: "General",
            message: "The recipient's\nmail server refused it.",
            diagnosticCode: ["smtp; 550 5.1.1 no such user", "second"],
          },
        }),
      ),
    ).toBe(
      "Permanent / General: The recipient's mail server refused it. smtp; 550 5.1.1 no such user",
    );
  });
  test("suppressed and failed say Resend's words; a delivery says nothing", () => {
    expect(
      deliveryDetail(
        "suppressed",
        event({
          suppressed: {
            type: "OnAccountSuppressionList",
            message: "Bounced before.",
          },
        }),
      ),
    ).toBe("OnAccountSuppressionList: Bounced before.");
    expect(
      deliveryDetail("failed", event({ failed: { reason: "quota" } })),
    ).toBe("quota");
    expect(deliveryDetail("delivered", event({}))).toBeNull();
    expect(deliveryDetail("failed", event({}))).toBeNull();
  });
  test("is capped", () => {
    const d = deliveryDetail(
      "failed",
      event({ failed: { reason: "x".repeat(900) } }),
    );
    expect(d!.length).toBe(500);
  });
});

describe("shouldApplyDelivery", () => {
  const t0 = new Date("2026-12-01T10:00:00Z");
  const t1 = new Date("2026-12-01T10:01:00Z");
  test("the first event always applies", () => {
    expect(
      shouldApplyDelivery(
        { delivery: null, deliveryAt: null },
        { delivery: "delayed", at: t0 },
      ),
    ).toBe(true);
  });
  test("a newer event wins; an older one never does", () => {
    expect(
      shouldApplyDelivery(
        { delivery: "delayed", deliveryAt: t0 },
        { delivery: "delivered", at: t1 },
      ),
    ).toBe(true);
    expect(
      shouldApplyDelivery(
        { delivery: "delivered", deliveryAt: t0 },
        { delivery: "complained", at: t1 },
      ),
    ).toBe(true);
    expect(
      shouldApplyDelivery(
        { delivery: "delivered", deliveryAt: t1 },
        { delivery: "bounced", at: t0 },
      ),
    ).toBe(false);
  });
  test("a verdict ends a deferral even when stamped before it", () => {
    expect(
      shouldApplyDelivery(
        { delivery: "delayed", deliveryAt: t1 },
        { delivery: "delivered", at: t0 },
      ),
    ).toBe(true);
  });
  test("delayed never overwrites a terminal state, even when newer", () => {
    for (const terminal of [
      "delivered",
      "bounced",
      "complained",
      "suppressed",
      "failed",
    ] as const) {
      expect(
        shouldApplyDelivery(
          { delivery: terminal, deliveryAt: t0 },
          { delivery: "delayed", at: t1 },
        ),
      ).toBe(false);
    }
    expect(
      shouldApplyDelivery(
        { delivery: "delayed", deliveryAt: t0 },
        { delivery: "delayed", at: t1 },
      ),
    ).toBe(true);
  });
});
