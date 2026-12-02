/**
 * The spawn scratch: one folder per process, slots whose names spawns reuse,
 * the lifeline named by inode, and the sweep of folders whose process is gone.
 */
import { describe, test, expect } from "bun:test";
import {
  closeSync,
  existsSync,
  fstatSync,
  mkdirSync,
  openSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { flockTry } from "@plugins/packages/plugins/flock/core";
import { envName } from "@plugins/infra/plugins/launcher/plugins/env-names/core";
import { spawnCaptured } from "./internal/spawn-captured";
import { claimSpawnFiles, sweepDeadScratch } from "./internal/spawn-scratch";

const BOUND = { timeoutMs: 10_000 } as const;

/** This process's scratch folder, made by a first claim if none ran yet. */
async function ownScratch(): Promise<string> {
  const files = await claimSpawnFiles();
  files.out.close();
  await files.release();
  return dirname(files.outPath);
}

describe("spawn scratch", () => {
  test("spawns share one folder and reuse their slot names", async () => {
    const dir = await ownScratch();
    // Several rounds of concurrent spawns: still one folder, a few slots.
    for (let round = 0; round < 5; round++) {
      const results = await Promise.all(
        Array.from({ length: 4 }, (_, i) =>
          spawnCaptured(["sh", "-c", `echo out${i}; echo err${i} >&2`], BOUND),
        ),
      );
      results.forEach((r, i) => {
        expect(r.stdout).toBe(`out${i}\n`);
        expect(r.stderr).toBe(`err${i}\n`);
      });
    }
    expect(basename(dir).startsWith(`sg-spawns-${process.pid}-`)).toBe(true);
    // Every spawn removed its files: only the owner lock is left.
    expect(readdirSync(dir)).toEqual(["owner"]);
    const a = await claimSpawnFiles();
    a.out.close();
    expect(dirname(a.outPath)).toBe(dir);
    // At most 4 spawns ran at once, so no slot above 3 was ever made.
    expect(Number(basename(a.outPath).split(".")[0])).toBeLessThan(4);
    await a.release();
  });

  test("the child's out file is its lifeline, held until release", async () => {
    const files = await claimSpawnFiles();
    files.out.close();
    const fd = openSync(files.outPath, "r");
    try {
      expect(flockTry(fd)).toBe(false);
      const value = files.lifeline.env[envName("PARENT_LIFELINE")];
      expect(value).toBe(
        `${fstatSync(fd, { bigint: true }).ino}:${files.outPath}`,
      );
      await files.release();
      // Released and removed: the path is gone, the old inode unlocked.
      expect(existsSync(files.outPath)).toBe(false);
      expect(flockTry(fd)).toBe(true);
    } finally {
      closeSync(fd);
    }
  });

  test("a reused slot's lifeline names a new inode", async () => {
    const first = await claimSpawnFiles();
    first.out.close();
    const firstValue = first.lifeline.env[envName("PARENT_LIFELINE")];
    await first.release();
    const second = await claimSpawnFiles();
    second.out.close();
    try {
      // Same name, so a late child of the first spawn finds this file there;
      // its inode differs, which lifeline-block reads as "my parent is gone".
      expect(second.outPath).toBe(first.outPath);
      expect(second.lifeline.env[envName("PARENT_LIFELINE")]).not.toBe(
        firstValue,
      );
    } finally {
      await second.release();
    }
  });

  test("the sweep removes a folder whose owner lock is free, and only that", async () => {
    const own = await ownScratch();
    const dead = join(tmpdir(), `sg-spawns-999999-test${process.pid}`);
    const live = join(tmpdir(), `sg-spawns-999998-test${process.pid}`);
    for (const d of [dead, live]) {
      mkdirSync(d);
      writeFileSync(join(d, "owner"), "");
      writeFileSync(join(d, "0.out"), "x");
    }
    const liveFd = openSync(join(live, "owner"), "r");
    expect(flockTry(liveFd)).toBe(true);
    try {
      await sweepDeadScratch();
      expect(existsSync(dead)).toBe(false);
      expect(existsSync(live)).toBe(true);
      // Our own folder's owner is locked by this process.
      expect(existsSync(own)).toBe(true);
    } finally {
      closeSync(liveFd);
      rmSync(live, { recursive: true, force: true });
    }
  });
});
