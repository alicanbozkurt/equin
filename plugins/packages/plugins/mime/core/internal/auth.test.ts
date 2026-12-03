import { describe, expect, test } from "bun:test";
import { signingDomains } from "./auth";
import { parseMimeMessage } from "./parse";

const f = (name: string, value: string) => ({ name, value });

describe("signingDomains", () => {
  test("the topmost Authentication-Results' passing signatures only", () => {
    expect(
      signingDomains([
        f(
          "Authentication-Results",
          "mx.google.com; dkim=pass header.i=@sendibt3.com header.s=mail header.b=Ab1; dkim=fail header.d=axeon-prime.com; spf=pass (google.com: domain of x@sendibt3.com designates 1.2.3.4 as permitted sender; ok) smtp.mailfrom=x@sendibt3.com",
        ),
        // An earlier hop's (the sender's side): proves nothing.
        f(
          "Authentication-Results",
          "evil.example; dkim=pass header.d=axeon-prime.com",
        ),
        f("DKIM-Signature", "v=1; a=rsa-sha256; d=axeon-prime.com; s=k1"),
      ]),
    ).toEqual(["sendibt3.com"]);
  });
  test("a checked message with no passing signature: none", () => {
    expect(
      signingDomains([
        f("Authentication-Results", "mx.google.com; dkim=fail header.d=x.com"),
        f("DKIM-Signature", "v=1; d=x.com; s=k"),
      ]),
    ).toEqual([]);
  });
  test("no check recorded: the signatures' own d=", () => {
    expect(
      signingDomains([
        f(
          "Authentication-Results",
          "mx.example; spf=pass smtp.mailfrom=a@b.com",
        ),
        f(
          "DKIM-Signature",
          "v=1; a=rsa-sha256; d=GoogleGroups.com; s=20230601",
        ),
        f("dkim-signature", "v=1; d=lindqvist.se; s=k"),
      ]),
    ).toEqual(["googlegroups.com", "lindqvist.se"]);
    expect(signingDomains([])).toEqual([]);
  });
});

test("parseMimeMessage reads the Sender and every DKIM signature", () => {
  const raw = [
    "DKIM-Signature: v=1; a=rsa-sha256;",
    " d=googlegroups.com; s=20230601",
    "DKIM-Signature: v=1; d=lindqvist.se; s=k",
    "From: Nora <nora@lindqvist.se>",
    "Sender: equin-dev@googlegroups.com",
    "Subject: hi",
    "",
    "body",
  ].join("\r\n");
  const m = parseMimeMessage(new TextEncoder().encode(raw));
  expect(m.sender).toEqual({
    name: null,
    address: "equin-dev@googlegroups.com",
  });
  expect(m.signedBy).toEqual(["googlegroups.com", "lindqvist.se"]);
});
