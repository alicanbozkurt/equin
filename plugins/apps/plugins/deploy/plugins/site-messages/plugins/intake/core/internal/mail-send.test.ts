import { describe, expect, test } from "bun:test";
import { siteMailSendIdKind } from "./id-kinds";
import { canarySendIdOfSubject, canarySubject } from "./mail-send";

describe("canarySendIdOfSubject", () => {
  test("reads back the id of the subject it was sent with", () => {
    const id = siteMailSendIdKind.mint();
    expect(canarySendIdOfSubject(canarySubject(id))).toBe(id);
    expect(canarySendIdOfSubject(` ${canarySubject(id)} `)).toBe(id);
  });

  test("any other subject is null", () => {
    const id = siteMailSendIdKind.mint();
    expect(canarySendIdOfSubject(`Re: ${canarySubject(id)}`)).toBeNull();
    expect(canarySendIdOfSubject("equin mail check ")).toBeNull();
    expect(canarySendIdOfSubject("equin mail check smsg-1-abc")).toBeNull();
    expect(canarySendIdOfSubject("Website message from a@b.c")).toBeNull();
  });
});
