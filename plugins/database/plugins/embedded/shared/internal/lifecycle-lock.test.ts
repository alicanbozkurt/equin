import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  lifecycleLockBusyMessage,
  takeClusterLifecycleLock,
} from "./lifecycle-lock";

let pgDir: string;
beforeEach(() => {
  pgDir = mkdtempSync(join(tmpdir(), "lifecycle-lock-"));
});
afterEach(() => {
  rmSync(pgDir, { recursive: true, force: true });
});

test("a second taker is busy and told who holds it; release frees it", async () => {
  const first = await takeClusterLifecycleLock(
    pgDir,
    "PostgreSQL major upgrade 18 → 19",
  );
  if (first.kind !== "held") throw new Error("not taken");
  // flock is per open file description: a second open in this process conflicts too.
  const second = await takeClusterLifecycleLock(
    pgDir,
    "a start of the cluster",
  );
  expect(second).toEqual({
    kind: "busy",
    holder: { pid: process.pid, what: "PostgreSQL major upgrade 18 → 19" },
  });
  if (second.kind !== "busy") throw new Error("unreachable");
  expect(lifecycleLockBusyMessage(second.holder)).toContain(
    `PostgreSQL major upgrade 18 → 19 in progress (pid ${process.pid})`,
  );
  await first.release();
  const third = await takeClusterLifecycleLock(pgDir, "a start of the cluster");
  if (third.kind !== "held") throw new Error("not taken after release");
  await third.release();
});

test("a child the holder spawns does not inherit the lock", async () => {
  const lock = await takeClusterLifecycleLock(pgDir, "a start of the cluster");
  if (lock.kind !== "held") throw new Error("not taken");
  // A long-lived child (the postmaster) must not keep the lock past its holder.
  const count = (pid: string) =>
    spawnSync("sh", ["-c", `lsof -p ${pid} | grep -c lifecycle.lock || true`], {
      encoding: "utf8",
    }).stdout.trim();
  // Control: the holder itself shows it, so lsof sees what this test asks.
  expect(count(String(process.pid))).toBe("1");
  expect(count("$$")).toBe("0");
  await lock.release();
});
