import { rename, rm, symlink } from "node:fs/promises";
import {
  lstat,
  readdir,
  readFile,
  readlink,
} from "@plugins/packages/plugins/timed-fs/core";
import { join } from "node:path";

/**
 * The cluster's data dir is a POINTER, not a constant.
 *
 * `postgres/current` is a relative symlink to the `data-pg<N>` dir the cluster
 * runs from. The dir's name says which major wrote it, and a data dir opens only
 * with that major — so the cluster's major is a fact of the disk
 * (`PG_VERSION`), not of the code: right after main declares a new major, the
 * live cluster is still the old one until its data is upgraded. Swapping the
 * pointer (a temp symlink renamed over it, atomic) is a major upgrade's commit
 * point; swapping it back is the revert. Relative, so a moved data root keeps it.
 *
 * `PG_MAJOR` keeps one meaning: the major main DECLARES (its binaries).
 */
export const CLUSTER_POINTER = "current";

const DATA_DIR_NAME = /^data-pg(\d+)$/;

/** The data dir `initdb` creates for a new cluster of `major`. */
export function dataDirName(major: number): string {
  return `data-pg${major}`;
}

/**
 * Where the cluster under a `postgres/` dir lives.
 *
 * - `cluster` — the data dir (a real `data-pg<N>` path, never through the
 *   pointer: a postmaster's `-D` and its pidfile name the real dir) and the
 *   major its `PG_VERSION` says. `pointer` is `false` for an install from
 *   before the pointer whose only cluster the pointer does not name yet
 *   ({@link adoptClusterPointer} writes it).
 * - `none` — no cluster at all: a fresh install, nothing initdb'd yet.
 */
export type ClusterDir =
  | { kind: "cluster"; dataDir: string; major: number; pointer: boolean }
  | { kind: "none" };

/**
 * Resolve the cluster under `pgDir` (`<root>/postgres`) WITHOUT writing: the
 * pointer's target when it exists, else the one `data-pg<N>` holding a cluster.
 * Every inconsistency is loud — a pointer that is not a symlink, names no
 * `data-pg<N>`, or names a dir holding no cluster; two clusters and no pointer
 * to say which is live.
 */
export async function resolveClusterDir(pgDir: string): Promise<ClusterDir> {
  const pointerPath = join(pgDir, CLUSTER_POINTER);
  const pointer = await readPointer(pointerPath);
  if (pointer !== null) {
    const dataDir = join(pgDir, pointer.name);
    const major = await readClusterMajor(dataDir);
    if (major === null) {
      throw new Error(
        `pg: ${pointerPath} names ${pointer.name}, which holds no cluster (no PG_VERSION). ` +
          `The pointer is only ever written to a complete cluster — not starting, and not creating one in its place. ` +
          `Point it at the data dir that holds the cluster (\`ln -sfn data-pg<N> ${pointerPath}\`).`,
      );
    }
    if (major !== pointer.major) {
      throw new Error(
        `pg: ${dataDir} holds a PostgreSQL ${major} cluster, but its name says ${pointer.major}`,
      );
    }
    return { kind: "cluster", dataDir, major, pointer: true };
  }

  const clusters: Array<{ dataDir: string; major: number }> = [];
  for (const name of await listDir(pgDir)) {
    if (!DATA_DIR_NAME.test(name)) continue;
    const dataDir = join(pgDir, name);
    const major = await readClusterMajor(dataDir);
    if (major !== null) clusters.push({ dataDir, major });
  }
  if (clusters.length === 0) return { kind: "none" };
  if (clusters.length > 1) {
    throw new Error(
      `pg: ${clusters.map((c) => c.dataDir).join(" and ")} each hold a cluster, and no ${pointerPath} says which is live. ` +
        `Point it at the live one (\`ln -s data-pg<N> ${pointerPath}\`) and move the other aside.`,
    );
  }
  return { kind: "cluster", ...clusters[0]!, pointer: false };
}

/**
 * Write the pointer to `dataDir` (a `data-pg<N>` directly under `pgDir`),
 * atomically: a temp symlink renamed over `current`, so a reader sees the old
 * pointer or the new one, never none. Run only by the cluster's lifecycle owner,
 * holding the lifecycle lock (`takeClusterLifecycleLock`).
 */
export async function writeClusterPointer(
  pgDir: string,
  dataDir: string,
): Promise<void> {
  const name = dataDir.slice(pgDir.length + 1);
  if (join(pgDir, name) !== dataDir || !DATA_DIR_NAME.test(name)) {
    throw new Error(
      `pg: ${dataDir} is not a data-pg<N> dir directly under ${pgDir}`,
    );
  }
  const temp = join(pgDir, `${CLUSTER_POINTER}.${process.pid}.tmp`);
  await rm(temp, { force: true });
  await symlink(name, temp);
  await rename(temp, join(pgDir, CLUSTER_POINTER));
}

/**
 * The cluster with its pointer written: an install from before the pointer gets
 * one naming its only cluster (`adopted` says so, for the caller to log). `none`
 * stays `none` — the pointer is written once initdb has made a cluster to name.
 */
export async function adoptClusterPointer(
  pgDir: string,
): Promise<{ cluster: ClusterDir; adopted: boolean }> {
  const cluster = await resolveClusterDir(pgDir);
  if (cluster.kind === "none" || cluster.pointer) {
    return { cluster, adopted: false };
  }
  await writeClusterPointer(pgDir, cluster.dataDir);
  return { cluster: { ...cluster, pointer: true }, adopted: true };
}

/** The major a data dir's `PG_VERSION` names, or null when the dir holds no cluster. */
export async function readClusterMajor(
  dataDir: string,
): Promise<number | null> {
  let text: string;
  try {
    text = await readFile(join(dataDir, "PG_VERSION"), "utf-8");
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw err;
  }
  const major = Number(text.trim());
  if (!Number.isInteger(major) || major <= 0) {
    throw new Error(
      `pg: ${join(dataDir, "PG_VERSION")} names no major version: ${JSON.stringify(text.slice(0, 40))}`,
    );
  }
  return major;
}

/** The pointer's target, or null when there is no pointer. */
async function readPointer(
  path: string,
): Promise<{ name: string; major: number } | null> {
  let isLink: boolean;
  try {
    isLink = (await lstat(path)).isSymbolicLink();
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw err;
  }
  if (!isLink) {
    throw new Error(
      `pg: ${path} is not a symlink: it must name the live data-pg<N> dir`,
    );
  }
  const name = await readlink(path);
  const m = DATA_DIR_NAME.exec(name);
  if (m === null) {
    throw new Error(
      `pg: ${path} names ${JSON.stringify(name)}, not a data-pg<N> dir beside it`,
    );
  }
  return { name, major: Number(m[1]) };
}

/** A dir's entries; none when the dir does not exist (no `postgres/` yet). */
async function listDir(dir: string): Promise<string[]> {
  try {
    return await readdir(dir);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw err;
  }
}
