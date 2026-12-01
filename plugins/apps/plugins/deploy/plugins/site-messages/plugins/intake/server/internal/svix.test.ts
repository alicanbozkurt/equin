import { describe, expect, test } from "bun:test";
import { svixSignature, verifySvixSignature } from "./svix";

const SECRET = `whsec_${btoa("a test signing key, 32 bytes long")}`;
const NOW_MS = 1_790_000_000_000;
const TS = String(NOW_MS / 1000);
const BODY = '{"type":"email.delivered"}';
const bytes = (s: string) => new TextEncoder().encode(s);

type Over = Partial<Record<"id" | "timestamp" | "signature", string | null>>;

async function headers(over: Over = {}) {
  return {
    id: "msg_1",
    timestamp: TS,
    signature: await svixSignature(SECRET, "msg_1", TS, BODY),
    ...over,
  };
}

const ok = async (over: Over = {}, body = BODY, secret = SECRET) =>
  (await verifySvixSignature(secret, await headers(over), bytes(body), NOW_MS))
    .ok;

describe("verifySvixSignature", () => {
  test("a delivery signed with the secret passes", async () => {
    expect(
      await verifySvixSignature(SECRET, await headers(), bytes(BODY), NOW_MS),
    ).toEqual({ ok: true });
  });

  test("any one of several v1 entries may match", async () => {
    const good = await svixSignature(SECRET, "msg_1", TS, BODY);
    expect(await ok({ signature: `v1,AAAA v2,xyz v1,!!notb64 ${good}` })).toBe(
      true,
    );
    expect(await ok({ signature: `v2,${good.slice(3)}` })).toBe(false);
  });

  test("a changed body, id or timestamp fails", async () => {
    expect(await ok({}, `${BODY} `)).toBe(false);
    expect(await ok({ id: "msg_2" })).toBe(false);
    expect(await ok({ timestamp: String(NOW_MS / 1000 + 1) })).toBe(false);
  });

  test("another secret fails", async () => {
    expect(await ok({}, BODY, `whsec_${btoa("another key")}`)).toBe(false);
  });

  test("a timestamp more than 5 minutes away fails, even correctly signed", async () => {
    const old = String(NOW_MS / 1000 - 301);
    expect(
      await verifySvixSignature(
        SECRET,
        await headers({
          timestamp: old,
          signature: await svixSignature(SECRET, "msg_1", old, BODY),
        }),
        bytes(BODY),
        NOW_MS,
      ),
    ).toEqual({
      ok: false,
      reason: "svix-timestamp is outside the 5-minute window",
    });
  });

  test("missing or malformed headers fail", async () => {
    expect(await ok({ signature: null })).toBe(false);
    expect(await ok({ timestamp: "abc" })).toBe(false);
  });
});

// Svix's own published example (docs.svix.com, "Verifying payloads manually"),
// the same signature Resend's docs show: pins the signed-content format, the
// key decoding and the header form against the real thing, not our own signer.
describe("Svix's published vector", () => {
  test("verifies", async () => {
    const verdict = await verifySvixSignature(
      "whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw",
      {
        id: "msg_p5jXN8AQM9LWM0D4loKWxJek",
        timestamp: "1614265330",
        signature: "v1,g0hM9SsE+OTPJTGt/tmIKtSyZlE3uFJELVlNIOLJ1OE=",
      },
      new TextEncoder().encode('{"test": 2432232314}'),
      1_614_265_330_000,
    );
    expect(verdict).toEqual({ ok: true });
  });
});
