import { describe, expect, test } from "bun:test";
import type { PublicPath } from "../core";
import {
  classifyProbe,
  endedOutage,
  publicPathChanged,
  publicPathDown,
  reducePublicPath,
  turnedDown,
  type ProbeEnv,
  type ProbeOutcome,
} from "./public-probe";

const HEALTH = JSON.stringify({
  ok: true,
  startedAt: 1,
  boot: "settled",
  runId: "release-1",
  composition: "website",
});

describe("classifyProbe", () => {
  test("200 with equin's health answer is ok", () => {
    expect(
      classifyProbe({
        kind: "answered",
        status: 200,
        via: "1.1 Caddy",
        body: HEALTH,
      }),
    ).toEqual({ kind: "ok" });
  });

  test("200 that is not a health answer fails as status", () => {
    const out = classifyProbe({
      kind: "answered",
      status: 200,
      via: null,
      body: "<html>parked</html>",
    });
    expect(out.kind === "failed" && out.failure.kind).toBe("status");
  });

  test("Cloudflare's 52x is the edge, whatever via says", () => {
    for (const status of [520, 521, 522, 523, 524, 525, 526, 527]) {
      expect(
        classifyProbe({ kind: "answered", status, via: null, body: "" }),
      ).toEqual({ kind: "failed", failure: { kind: "edge", status } });
    }
  });

  test("502/503/504 through Caddy is the proxy", () => {
    expect(
      classifyProbe({
        kind: "answered",
        status: 502,
        via: "1.1 Caddy",
        body: "",
      }),
    ).toEqual({ kind: "failed", failure: { kind: "proxy", status: 502 } });
  });

  test("502 not through Caddy, or a 404, is a status", () => {
    const a = classifyProbe({
      kind: "answered",
      status: 502,
      via: null,
      body: "",
    });
    expect(a).toEqual({
      kind: "failed",
      failure: { kind: "status", status: 502, detail: "HTTP 502" },
    });
    const b = classifyProbe({
      kind: "answered",
      status: 404,
      via: "1.1 Caddy",
      body: "Not Found",
    });
    expect(b).toEqual({
      kind: "failed",
      failure: { kind: "status", status: 404, detail: "Not Found" },
    });
  });

  test("no answer", () => {
    expect(classifyProbe({ kind: "no-answer", error: "timed out" })).toEqual({
      kind: "failed",
      failure: { kind: "no-answer", error: "timed out" },
    });
  });
});

describe("reducePublicPath", () => {
  const T = 1_000_000;
  const up: ProbeEnv = { linkState: "live", deployRunning: false };
  const boxDown: ProbeEnv = { linkState: "down", deployRunning: false };
  const deploying: ProbeEnv = { linkState: "live", deployRunning: true };
  const ok: ProbeOutcome = { kind: "ok" };
  const e522: ProbeOutcome = {
    kind: "failed",
    failure: { kind: "edge", status: 522 },
  };
  const silent: ProbeOutcome = {
    kind: "failed",
    failure: { kind: "no-answer", error: "fetch failed" },
  };

  test("ok keeps its since; a recovery starts a new one", () => {
    const first = reducePublicPath({ kind: "pending" }, ok, up, T);
    expect(first).toEqual({ kind: "ok", since: T });
    expect(reducePublicPath(first, ok, up, T + 60_000)).toBe(first);
    const failing = reducePublicPath(first, e522, up, T + 60_000);
    expect(reducePublicPath(failing, ok, up, T + 120_000)).toEqual({
      kind: "ok",
      since: T + 120_000,
    });
  });

  test("consecutive answered failures count, since is the first miss", () => {
    let p: PublicPath = { kind: "ok", since: 0 };
    for (let i = 0; i < 3; i++) p = reducePublicPath(p, e522, up, T + i);
    expect(p).toEqual({
      kind: "failing",
      since: T,
      lastAt: T + 2,
      misses: 3,
      failure: { kind: "edge", status: 522 },
      probes: 3,
      kinds: [{ kind: "edge", status: 522 }],
      linkStates: ["live"],
    });
    expect(publicPathDown(p)).toBe(true);
  });

  test("an answered failure counts even while the box is down", () => {
    const p = reducePublicPath({ kind: "pending" }, e522, boxDown, T);
    expect(p.kind === "failing" && p.misses).toBe(1);
  });

  test("no answer counts only while the link is live", () => {
    const a = reducePublicPath({ kind: "pending" }, silent, boxDown, T);
    expect(a.kind === "failing" && a.misses).toBe(0);
    const b = reducePublicPath(a, silent, up, T + 1);
    expect(b.kind === "failing" && b.misses).toBe(1);
  });

  test("nothing counts during a deploy", () => {
    const p = reducePublicPath({ kind: "pending" }, e522, deploying, T);
    expect(p.kind === "failing" && p.misses).toBe(0);
  });

  test("turnedDown fires once, on the threshold-crossing probe", () => {
    let p: PublicPath = { kind: "pending" };
    const crossings: number[] = [];
    for (let i = 0; i < 6; i++) {
      const next = reducePublicPath(p, e522, up, T + i);
      if (turnedDown(p, next)) crossings.push(i);
      p = next;
    }
    expect(crossings).toEqual([2]);
  });

  test("a gap between probes starts a new outage", () => {
    let p: PublicPath = { kind: "pending" };
    p = reducePublicPath(p, e522, up, T);
    p = reducePublicPath(p, e522, up, T + 60_000);
    // Main was stopped for an hour: the old count does not carry over.
    const after = reducePublicPath(p, e522, up, T + 3_600_000);
    expect(after).toMatchObject({
      since: T + 3_600_000,
      misses: 1,
    });
    expect(turnedDown(p, after)).toBe(false);
  });

  test("an ok record is no change; a failing one moves its lastAt", () => {
    const ok1 = reducePublicPath({ kind: "pending" }, ok, up, T);
    expect(publicPathChanged(ok1, reducePublicPath(ok1, ok, up, T + 1))).toBe(
      false,
    );
    const a = reducePublicPath({ kind: "pending" }, silent, boxDown, T);
    const b = reducePublicPath(a, silent, boxDown, T + 60_000);
    expect(b).toMatchObject({ misses: 0, since: T, lastAt: T + 60_000 });
  });
});

describe("endedOutage", () => {
  const T = 1_000_000;
  const up: ProbeEnv = { linkState: "live", deployRunning: false };
  const unlinked: ProbeEnv = { linkState: "unlinked", deployRunning: false };
  const ok: ProbeOutcome = { kind: "ok" };
  const e522: ProbeOutcome = {
    kind: "failed",
    failure: { kind: "edge", status: 522 },
  };
  const silent: ProbeOutcome = {
    kind: "failed",
    failure: { kind: "no-answer", error: "fetch failed" },
  };

  /** Run probes from `start`, returning every outage they ended. */
  function run(
    start: PublicPath,
    probes: [ProbeOutcome, ProbeEnv, number][],
  ): ReturnType<typeof endedOutage>[] {
    let p = start;
    const ended: ReturnType<typeof endedOutage>[] = [];
    for (const [outcome, env, at] of probes) {
      const next = reducePublicPath(p, outcome, env, at);
      const e = endedOutage("dpl-1", p, next);
      if (e !== null) ended.push(e);
      p = next;
    }
    return ended;
  }

  test("failing → ok ends exactly one outage, a sub-threshold one included", () => {
    const ended = run({ kind: "ok", since: 0 }, [
      [silent, unlinked, T],
      [e522, up, T + 60_000],
      [ok, up, T + 120_000],
      [ok, up, T + 180_000],
    ]);
    expect(ended).toEqual([
      {
        id: `dpl-1@${String(T)}`,
        deploymentId: "dpl-1",
        since: new Date(T),
        lastMissAt: new Date(T + 60_000),
        endedAt: new Date(T + 120_000),
        misses: 1,
        probes: 2,
        kinds: [
          { kind: "no-answer", status: null },
          { kind: "edge", status: 522 },
        ],
        linkStates: ["unlinked", "live"],
      },
    ]);
  });

  test("ok → ok, pending → ok and failing → failing end nothing", () => {
    expect(
      run({ kind: "pending" }, [
        [ok, up, T],
        [ok, up, T + 60_000],
        [e522, up, T + 120_000],
        [e522, up, T + 180_000],
      ]),
    ).toEqual([]);
  });

  test("a gap ends the old outage unseen and starts a new one", () => {
    const ended = run({ kind: "ok", since: 0 }, [
      [e522, up, T],
      [e522, up, T + 3_600_000],
    ]);
    expect(ended).toMatchObject([
      { since: new Date(T), lastMissAt: new Date(T), endedAt: null, probes: 1 },
    ]);
  });

  test("a record kept before the tally counts at least its misses", () => {
    const old = {
      kind: "failing",
      since: T,
      lastAt: T,
      misses: 2,
      failure: { kind: "edge", status: 522 },
      probes: 0,
      kinds: [],
      linkStates: [],
    } as const satisfies PublicPath;
    expect(
      endedOutage("dpl-1", old, { kind: "ok", since: T + 60_000 })?.probes,
    ).toBe(2);
  });
});
