import {
  joinAppPath,
  type AppPath,
} from "@plugins/infra/plugins/host-fs/plugins/user-path/core";
import {
  envName,
  readEnv,
} from "@plugins/infra/plugins/launcher/plugins/env-names/core";
import { basename, join } from "node:path";
import { resolveClusterDir, type ClusterDir } from "./cluster-dir";
import { pgClusterDir } from "../../data-dirs";
import { LEGACY_IDS } from "@plugins/framework/plugins/product-name/core";
import { serviceLogFile } from "@plugins/infra/plugins/launcher/plugins/gateway-logs/data-dirs";
import pgMajorDeclaration from "../pg-major.json";

// Per-instance port override. Default 5433 (dev cluster). A local release preview
// runs PG alongside the dev cluster on the same host; PG binds no TCP listener,
// but the port still names its Unix socket file, so the preview manager hands
// each preview its own port via this env var.
// Frozen at import time, like every path constant; the launcher/start scripts set
// it in the process env before this module is first imported.
function resolvePgPort(): number {
  const raw = readEnv("PG_PORT");
  if (raw === undefined) return 5433;
  const n = Number(raw);
  if (!Number.isInteger(n) || n <= 0) {
    throw new Error(`Invalid ${envName("PG_PORT")}: ${raw}`);
  }
  return n;
}

export const PG_PORT = resolvePgPort();
export const PG_USER = LEGACY_IDS.pgUser;

// The base database, and main's namespace: the one database that is nobody's
// copy. Every other database in the app — a worktree's fork, a served
// composition's — is minted from this one, so the cluster is not usable until
// it exists. Pinned to `MAIN_WORKTREE_NAME` by `paths.test.ts`.
export const PG_BASE_DATABASE = LEGACY_IDS.pgBaseDatabase;

/**
 * The major main DECLARES: its server binaries' (`postgres-binaries`, and
 * `embedded:server-major` holds bun.lock to it). NOT necessarily the live
 * cluster's — right after a bump the cluster is still the old major until its
 * data is upgraded; that one is {@link clusterMajor}.
 */
export const PG_MAJOR: number = pgMajorOf(pgMajorDeclaration);

/**
 * Where the declaration lives, repo-relative: what reads the major ANOTHER
 * commit declares (a release tag's, `git show <tag>:<path>`) reads it here.
 */
export const PG_MAJOR_DECLARATION_PATH =
  "plugins/database/plugins/embedded/shared/pg-major.json";

/** The major a `pg-major.json` text declares; throws on anything else. */
export function parsePgMajorDeclaration(text: string): number {
  return pgMajorOf(JSON.parse(text));
}

function pgMajorOf(declaration: unknown): number {
  const major =
    typeof declaration === "object" &&
    declaration !== null &&
    "major" in declaration
      ? declaration.major
      : undefined;
  if (typeof major !== "number" || !Number.isInteger(major) || major < 1)
    throw new Error(
      `${PG_MAJOR_DECLARATION_PATH} declares no PostgreSQL major: ${JSON.stringify(declaration).slice(0, 200)}`,
    );
  return major;
}
export const MAX_CONNECTIONS = 500;

// The cluster directory is DECLARED in this plugin's `data-dirs/index.ts` (a
// grandfathered `services/postgres` whose `legacyLocation` pins it exactly where
// the running postmaster already has it), so the literal name lives in one place
// and pgbouncer — which writes its own config/pid/log beside the cluster —
// imports that same declaration instead of re-joining the root.
export const PG_DIR = pgClusterDir.path;

/**
 * The live cluster under THIS process's data root, read from its pointer
 * (`postgres/current`, see `cluster-dir.ts`) on every call — never frozen at
 * import, since a major upgrade swaps it under a running process. `none` before
 * the first initdb.
 */
export function clusterDir(): Promise<ClusterDir> {
  return resolveClusterDir(PG_DIR);
}

/** The live cluster's major (its data dir's `PG_VERSION`), or null when no cluster exists yet. */
export async function clusterMajor(): Promise<number | null> {
  const cluster = await clusterDir();
  return cluster.kind === "cluster" ? cluster.major : null;
}

// The PG Unix socket directory. Decoupled from PG_DIR via an env override so a
// packaged install whose data root is a long OS app-data path (macOS
// `~/Library/Application Support/<bundle>/…`) can keep the socket under a SHORT
// path and stay within the 104-byte `sun_path` limit, while the cluster *data*
// stays in app-data. Sockets are ephemeral (remade on each PG start), so a short
// `/tmp`-rooted dir is safe. Default unchanged ⇒ dev byte-identical. The pgbouncer
// plugin reads the SAME env var so both agree on the socket dir. Frozen at import
// time, like every path constant; the launcher sets it before this module loads.
export const PG_SOCKET_DIR = readEnv("PG_SOCKET_DIR") ?? join(PG_DIR, "socket");

/** The cluster's service name in the gateway's supervisor (`database.json`). */
export const PG_SERVICE_NAME = "postgres";

/**
 * Postgres's log, the gateway's service channel: written by the cluster itself
 * (its logging collector appends to it — `clusterLogSettings`), bounded by the
 * gateway, whose watchdog moves it into the channel's backups past the bound
 * and has the start script reopen it (`--reopen-log`).
 */
export const PG_LOG_FILE = serviceLogFile(PG_SERVICE_NAME);

/**
 * Where Postgres wrote its own log (`pg_ctl -l`) before the relay, unrotated.
 * Read by the start script's one-shot move of it into {@link PG_LOG_FILE}'s
 * rotation, and written only by a cluster started by a gateway that predates
 * the relay. Delete with that migration once no machine has the file.
 */
export const PG_LEGACY_LOG_FILE = joinAppPath(PG_DIR, "postgres.log");

/**
 * The PG postmaster pidfile under an arbitrary install root, through that
 * root's cluster pointer — so teardown (a preview's PG, rooted at its
 * `/tmp/sgp/XXXXXX` data dir) and root-migration find the live postmaster
 * whatever its major. Null when the root has no cluster at all: nothing to stop.
 */
export async function pgPostmasterPidFile(
  root: AppPath,
): Promise<AppPath | null> {
  const pgDir = joinAppPath(root, "postgres");
  const cluster = await resolveClusterDir(pgDir);
  if (cluster.kind === "none") return null;
  return joinAppPath(pgDir, basename(cluster.dataDir), "postmaster.pid");
}

/** A data dir's postmaster lock file. */
export function postmasterPidFileOf(dataDir: string): string {
  return join(dataDir, "postmaster.pid");
}
