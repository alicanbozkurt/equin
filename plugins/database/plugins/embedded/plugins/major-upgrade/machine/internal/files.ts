import { mkdir, open, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  lstat,
  readFile,
  readlink,
} from "@plugins/packages/plugins/timed-fs/core";
import { flockTry } from "@plugins/packages/plugins/flock/core";
import { dataDirName } from "@plugins/database/plugins/embedded/server";
import {
  FailureMarkSchema,
  UpgradeBlockedSchema,
  UpgradeStatusSchema,
  type FailureMark,
  type UpgradeBlocked,
  type UpgradeStatus,
} from "../../core";

/**
 * Where an upgrade's state lives, under the cluster's `postgres/` dir: beside
 * the data dirs it moves, so a data root moved elsewhere carries it.
 */
export interface UpgradePaths {
  pgDir: string;
  status: string;
  mark: string;
  blocked: string;
  lock: string;
}

export function upgradePaths(pgDir: string): UpgradePaths {
  return {
    pgDir,
    status: join(pgDir, "upgrade-status.json"),
    mark: join(pgDir, "upgrade-failed.json"),
    blocked: join(pgDir, "upgrade-blocked.json"),
    lock: join(pgDir, "upgrade.lock"),
  };
}

/** The dirs one window works with. None but `old` is ever the live cluster before the commit. */
export interface WindowDirs {
  /** The live cluster's data dir: read, never written (it stays the rollback). */
  old: string;
  /** The throwaway copy of `old` that `pg_upgrade --swap` consumes. */
  copy: string;
  /** The new major's cluster while it is built (initdb, then pg_upgrade). */
  partial: string;
  /** The new cluster once complete; the pointer is swapped to it. */
  next: string;
}

export function windowDirs(
  pgDir: string,
  from: number,
  to: number,
): WindowDirs {
  return {
    old: join(pgDir, dataDirName(from)),
    copy: join(pgDir, `${dataDirName(from)}.upgrade-copy`),
    partial: join(pgDir, `${dataDirName(to)}.partial`),
    next: join(pgDir, dataDirName(to)),
  };
}

export async function readStatus(
  paths: UpgradePaths,
): Promise<UpgradeStatus | null> {
  const json = await readJson(paths.status);
  return json === null ? null : UpgradeStatusSchema.parse(json);
}

export async function writeStatus(
  paths: UpgradePaths,
  status: UpgradeStatus,
): Promise<void> {
  await writeJsonAtomically(paths.status, UpgradeStatusSchema.parse(status));
}

export async function readFailureMark(
  paths: UpgradePaths,
): Promise<FailureMark | null> {
  const json = await readJson(paths.mark);
  return json === null ? null : FailureMarkSchema.parse(json);
}

export async function writeFailureMark(
  paths: UpgradePaths,
  mark: FailureMark,
): Promise<void> {
  await writeJsonAtomically(paths.mark, FailureMarkSchema.parse(mark));
}

export async function clearFailureMark(paths: UpgradePaths): Promise<void> {
  await rm(paths.mark, { force: true });
}

export async function readBlocked(
  paths: UpgradePaths,
): Promise<UpgradeBlocked | null> {
  const json = await readJson(paths.blocked);
  return json === null ? null : UpgradeBlockedSchema.parse(json);
}

export async function writeBlocked(
  paths: UpgradePaths,
  blocked: UpgradeBlocked,
): Promise<void> {
  await writeJsonAtomically(paths.blocked, UpgradeBlockedSchema.parse(blocked));
}

export async function clearBlocked(paths: UpgradePaths): Promise<void> {
  await rm(paths.blocked, { force: true });
}

/**
 * The major the pointer (`postgres/current`) names, read from the dir name it
 * points at — the commit point's own record, never the data dir's contents.
 * Null when there is no pointer.
 */
export async function pointerMajor(pgDir: string): Promise<number | null> {
  const path = join(pgDir, "current");
  try {
    if (!(await lstat(path)).isSymbolicLink()) {
      throw new Error(`pg upgrade: ${path} is not a symlink`);
    }
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw err;
  }
  const name = await readlink(path);
  const m = /^data-pg(\d+)$/.exec(name);
  if (m === null) {
    throw new Error(
      `pg upgrade: ${path} names ${JSON.stringify(name)}, not a data-pg<N> dir`,
    );
  }
  return Number(m[1]);
}

/**
 * The upgrader's own lock (`postgres/upgrade.lock`): one upgrader at a time —
 * a check, a window, a revert. Separate from the cluster's lifecycle lock,
 * which a window takes only while the cluster is down: a live check holding
 * the lifecycle lock would fail every start the gateway's watchdog runs
 * meanwhile. Non-blocking; the kernel drops it with its holder, so a
 * `upgrading` status found with this lock free is an interrupted window.
 */
export async function takeUpgradeLock(
  paths: UpgradePaths,
): Promise<{ release: () => Promise<void> } | null> {
  await mkdir(paths.pgDir, { recursive: true });
  const file = await open(paths.lock, "a");
  if (!flockTry(file.fd)) {
    await file.close();
    return null;
  }
  return { release: () => file.close() };
}

async function readJson(path: string): Promise<unknown> {
  let text: string;
  try {
    text = await readFile(path, "utf-8");
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw err;
  }
  return JSON.parse(text);
}

async function writeJsonAtomically(
  path: string,
  value: unknown,
): Promise<void> {
  const temp = `${path}.${process.pid}.tmp`;
  await writeFile(temp, `${JSON.stringify(value, null, 2)}\n`);
  await rename(temp, path);
}
