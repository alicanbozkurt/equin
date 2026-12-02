import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chmod, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PG_CLIENT_TOOLS } from "@plugins/database/plugins/client-tools/core";
import type { UpgradeStatus } from "../../core";
import {
  bootUpgradeDue,
  releaseBundleSides,
  type ReleaseBundlePg,
} from "./release-host";

const committed = (
  over: Partial<UpgradeStatus & { state: "committed" }> = {},
): UpgradeStatus => ({
  state: "committed",
  from: 18,
  to: 19,
  at: "2026-12-01T00:00:00.000Z",
  windowMs: 1000,
  oldDir: "/x/data-pg18",
  oldDirDeleteAfter: "2026-12-31T00:00:00.000Z",
  oldDirDeletedAt: null,
  analyze: "pending",
  fixups: "done",
  pendingRestart: [],
  ...over,
});

describe("bootUpgradeDue", () => {
  test("no cluster yet: nothing (the start script initdb's the bundle's major)", () => {
    expect(
      bootUpgradeDue({ clusterMajor: null, bundleMajor: 19, status: null }),
    ).toEqual({ kind: "none" });
  });

  test("a cluster of the bundle's major: nothing", () => {
    expect(
      bootUpgradeDue({ clusterMajor: 19, bundleMajor: 19, status: null }),
    ).toEqual({ kind: "none" });
  });

  test("a cluster newer than the bundle: nothing here (the start script refuses it)", () => {
    expect(
      bootUpgradeDue({ clusterMajor: 20, bundleMajor: 19, status: null }),
    ).toEqual({ kind: "none" });
  });

  test("one major behind: upgrade, starting the old cluster for the live pre-check", () => {
    expect(
      bootUpgradeDue({ clusterMajor: 18, bundleMajor: 19, status: null }),
    ).toEqual({ kind: "upgrade", from: 18, to: 19, startOld: true });
  });

  test("two majors behind: upgrade (the plan blocks it) without starting what the bundle cannot run", () => {
    expect(
      bootUpgradeDue({ clusterMajor: 17, bundleMajor: 19, status: null }),
    ).toEqual({ kind: "upgrade", from: 17, to: 19, startOld: false });
  });

  test("an interrupted window: recover, whatever the cluster's major", () => {
    const status: UpgradeStatus = {
      state: "upgrading",
      from: 18,
      to: 19,
      step: "pg-upgrade",
      startedAt: "2026-12-01T00:00:00.000Z",
      pid: 1,
      attempt: 1,
      heldBackends: [],
      estimateSeconds: 40,
    };
    expect(
      bootUpgradeDue({ clusterMajor: 18, bundleMajor: 19, status }),
    ).toEqual({ kind: "recover" });
    expect(
      bootUpgradeDue({ clusterMajor: 19, bundleMajor: 19, status }),
    ).toEqual({ kind: "recover" });
  });

  test("a committed upgrade with fixups to rerun: finish", () => {
    expect(
      bootUpgradeDue({
        clusterMajor: 19,
        bundleMajor: 19,
        status: committed({ fixups: "failed" }),
      }),
    ).toEqual({ kind: "finish" });
  });

  test("a committed upgrade with nothing left (analyze pending is the backend's): nothing", () => {
    expect(
      bootUpgradeDue({
        clusterMajor: 19,
        bundleMajor: 19,
        status: committed(),
      }),
    ).toEqual({ kind: "none" });
  });
});

describe("releaseBundleSides", () => {
  let root: string;

  /** A fake bundle tree: shell `postgres` scripts naming a major, empty tools. */
  async function fakeServer(dir: string, major: number): Promise<string> {
    const bin = join(dir, "native", "bin");
    await mkdir(bin, { recursive: true });
    await writeFile(join(dir, "native", "pg-symlinks.json"), "[]");
    await writeFile(
      join(bin, "postgres"),
      `#!/bin/sh\necho "postgres (PostgreSQL) ${major}.1"\n`,
    );
    await chmod(join(bin, "postgres"), 0o755);
    for (const tool of ["pg_ctl", "initdb"]) {
      await writeFile(join(bin, tool), "");
    }
    return bin;
  }

  async function fakeClient(dir: string, tools: readonly string[]) {
    await mkdir(dir, { recursive: true });
    for (const tool of tools) await writeFile(join(dir, tool), "");
    return dir;
  }

  async function bundle(opts: {
    name: string;
    current: number;
    previous: number;
    prevClient?: readonly string[];
  }): Promise<ReleaseBundlePg> {
    const b = join(root, opts.name);
    return {
      serverBin: await fakeServer(join(b, "pg"), opts.current),
      clientBin: await fakeClient(join(b, "pg-client", "bin"), PG_CLIENT_TOOLS),
      prevServerBin: await fakeServer(join(b, "pg-prev"), opts.previous),
      prevClientBin: await fakeClient(
        join(b, "pg-prev", "client", "bin"),
        opts.prevClient ?? PG_CLIENT_TOOLS,
      ),
      startBin: join(b, "pg", "pg-start"),
    };
  }

  beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), "release-sides-"));
  });
  afterAll(async () => {
    await rm(root, { recursive: true, force: true });
  });

  test("both trees of their majors: ok, each side its own tree", async () => {
    const pg = await bundle({ name: "ok", current: 19, previous: 18 });
    expect(await releaseBundleSides(pg, 19)(18)).toEqual({
      kind: "ok",
      from: {
        major: 18,
        serverBin: pg.prevServerBin,
        clientBin: pg.prevClientBin,
      },
      to: { major: 19, serverBin: pg.serverBin, clientBin: pg.clientBin },
    });
  });

  test("a cluster two majors behind: nothing in the bundle starts it", async () => {
    const pg = await bundle({ name: "gap", current: 19, previous: 18 });
    const r = await releaseBundleSides(pg, 19)(17);
    expect(r.kind).toBe("missing");
    if (r.kind === "missing") expect(r.from[0]).toContain("PostgreSQL 17");
  });

  test("pg-prev still on the bundle's major (before the first bump): refused by its major", async () => {
    const pg = await bundle({ name: "same", current: 19, previous: 19 });
    const r = await releaseBundleSides(pg, 19)(18);
    expect(r.kind).toBe("missing");
    if (r.kind === "missing") {
      expect(r.from).toEqual([
        `postgres at ${pg.prevServerBin} is PostgreSQL 19, not 18`,
      ]);
      expect(r.to).toEqual([]);
    }
  });

  test("an old side without pg_controldata: named", async () => {
    const pg = await bundle({
      name: "tools",
      current: 19,
      previous: 18,
      prevClient: ["pg_resetwal"],
    });
    const r = await releaseBundleSides(pg, 19)(18);
    expect(r).toEqual({ kind: "missing", from: ["pg_controldata"], to: [] });
  });
});
