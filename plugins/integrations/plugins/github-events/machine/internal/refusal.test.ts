import { describe, expect, test } from "bun:test";
import { hookIdOf, unsignedDelivery } from "./refusal";

const current = [
  { repo: "equinai/equin", hookId: "721576492" },
  { repo: "equinai/pgbouncer-embedded", hookId: null },
];

const github = {
  "x-github-event": "workflow_job",
  "x-github-delivery": "72d3162e-cc78-11e3-81ab-4c9367dc0958",
  "x-github-hook-installation-target-type": "repository",
  "x-github-hook-installation-target-id": "1296269",
  "x-hub-signature-256": "sha256=00",
};

describe("unsigned delivery refusal", () => {
  test("a hook that is no current forwarder's: the body names the sender, never the running forwarders", () => {
    const r = unsignedDelivery(
      new Headers({ ...github, "x-github-hook-id": "700000001" }),
      current,
    );
    expect(r.body).toBe(
      "signature does not match any forwarder's secret: no current forwarder's hook (a forwarder start that is gone, or another webhook pointed here): workflow_job delivery 72d3162e-cc78-11e3-81ab-4c9367dc0958, hook 700000001, on repository 1296269\n",
    );
    // The http-refusals log keeps the first 300 characters of a body.
    expect(r.body.length).toBeLessThanOrEqual(300);
    expect(r.body).not.toContain("equinai");
    expect(r.detail).toContain(
      "current forwarder hooks: equinai/equin=721576492, equinai/pgbouncer-embedded=not known yet",
    );
  });

  test("a repo's current hook whose secret still fails says so, the repo only in the detail", () => {
    const r = unsignedDelivery(
      new Headers({ ...github, "x-github-hook-id": "721576492" }),
      current,
    );
    expect(r.body).toContain(
      "a current forwarder's hook, yet its secret fails",
    );
    expect(r.body.length).toBeLessThanOrEqual(300);
    expect(r.body).not.toContain("equinai");
    expect(r.detail).toContain("(equinai/equin's hook)");
  });

  test("a request without GitHub's hook headers is not from a hook", () => {
    const r = unsignedDelivery(new Headers({}), []);
    expect(r.body).toBe(
      "signature does not match any forwarder's secret: not from a GitHub hook (no X-GitHub-Hook-ID): (no event) delivery (no id), unsigned\n",
    );
    expect(r.detail).toContain("no forwarder runs on this backend");
  });

  test("a hostile header value stays one bounded line", () => {
    const r = unsignedDelivery(
      new Headers({
        "x-github-event": "ping",
        "x-github-hook-id": `1 2${"x".repeat(200)}`,
      }),
      current,
    );
    expect(r.body).toContain("hook 1?2");
    expect(r.body).toContain("…, unsigned");
    expect(r.body.trimEnd()).not.toContain("\n");
  });
});

describe("hook id", () => {
  test("only digits are a hook id", () => {
    expect(hookIdOf("721576492")).toBe("721576492");
    expect(hookIdOf("72 1")).toBeNull();
    expect(hookIdOf("")).toBeNull();
    expect(hookIdOf(null)).toBeNull();
  });
});
