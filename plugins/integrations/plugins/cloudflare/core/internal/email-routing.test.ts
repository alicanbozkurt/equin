import { describe, expect, test } from "bun:test";
import {
  judgeMx,
  routeFor,
  spfIncludesCloudflare,
  type EmailRouting,
} from "./email-routing";

describe("judgeMx", () => {
  test("Cloudflare's three route hosts", () => {
    expect(
      judgeMx([
        { exchange: "route2.mx.cloudflare.net", priority: 20 },
        { exchange: "route1.mx.cloudflare.net.", priority: 10 },
        { exchange: "ROUTE3.mx.cloudflare.net", priority: 30 },
      ]),
    ).toEqual({
      kind: "cloudflare",
      hosts: [
        "route1.mx.cloudflare.net",
        "route2.mx.cloudflare.net",
        "route3.mx.cloudflare.net",
      ],
    });
  });
  test("Namecheap's forwarder (the 2026-11-23 incident)", () => {
    expect(
      judgeMx([{ exchange: "eforward1.registrar-servers.com", priority: 10 }]),
    ).toEqual({
      kind: "elsewhere",
      hosts: ["eforward1.registrar-servers.com"],
      others: ["eforward1.registrar-servers.com"],
    });
  });
  test("one stray host among Cloudflare's is elsewhere", () => {
    expect(
      judgeMx([
        { exchange: "route1.mx.cloudflare.net", priority: 10 },
        { exchange: "mx.example.com", priority: 50 },
      ]).kind,
    ).toBe("elsewhere");
  });
  test("a lookalike host is not Cloudflare's", () => {
    expect(
      judgeMx([{ exchange: "route1.mx.cloudflare.net.evil.com", priority: 1 }])
        .kind,
    ).toBe("elsewhere");
  });
  test("no MX", () => {
    expect(judgeMx([])).toEqual({ kind: "none" });
  });
});

describe("spfIncludesCloudflare", () => {
  test("found across chunks", () => {
    expect(
      spfIncludesCloudflare([
        ["v=spf1 include:_spf.mx.", "cloudflare.net ~all"],
      ]),
    ).toBe(true);
  });
  test("absent", () => {
    expect(
      spfIncludesCloudflare([
        ["v=spf1 include:spf.efwd.registrar-servers.com ~all"],
        ["google-site-verification=x"],
      ]),
    ).toBe(false);
  });
});

const forward = (to: string, value?: string) => ({
  enabled: true,
  matchers:
    value === undefined
      ? [{ type: "all" }]
      : [{ type: "literal", field: "to", value }],
  actions: [{ type: "forward", value: [to] }],
});

function routing(over: Partial<EmailRouting> = {}): EmailRouting {
  return {
    settings: { enabled: true, status: "ready" },
    rules: [],
    catchAll: { ...forward("me@gmail.com"), enabled: false },
    ...over,
  };
}

describe("routeFor", () => {
  test("an address rule", () => {
    expect(
      routeFor(
        "Hello@equin.ai",
        routing({ rules: [forward("me@gmail.com", "hello@equin.ai")] }),
      ),
    ).toEqual({ kind: "forward", by: "rule", to: ["me@gmail.com"] });
  });
  test("the catch-all, enabled", () => {
    expect(
      routeFor(
        "hello@equin.ai",
        routing({ catchAll: forward("me@gmail.com") }),
      ),
    ).toEqual({
      kind: "forward",
      by: "catch-all",
      to: ["me@gmail.com"],
    });
  });
  test("no rule and the catch-all Disabled (the 2026-11-25 incident)", () => {
    expect(routeFor("hello@equin.ai", routing())).toEqual({
      kind: "nowhere",
      why: "no-rule",
    });
  });
  test("a disabled address rule does not count", () => {
    expect(
      routeFor(
        "hello@equin.ai",
        routing({
          rules: [
            { ...forward("me@gmail.com", "hello@equin.ai"), enabled: false },
          ],
        }),
      ).kind,
    ).toBe("nowhere");
  });
  test("Email Routing off", () => {
    expect(
      routeFor(
        "hello@equin.ai",
        routing({ settings: { enabled: false, status: "unconfigured" } }),
      ),
    ).toEqual({ kind: "nowhere", why: "routing-disabled" });
  });
  test("a drop rule", () => {
    expect(
      routeFor(
        "hello@equin.ai",
        routing({
          catchAll: {
            enabled: true,
            matchers: [{ type: "all" }],
            actions: [{ type: "drop" }],
          },
        }),
      ),
    ).toEqual({ kind: "dropped", by: "catch-all" });
  });
});
