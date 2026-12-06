import type { DatabaseCluster } from "@plugins/database/plugins/embedded/core";
import {
  joinAppPath,
  type AppPath,
} from "@plugins/infra/plugins/host-fs/plugins/user-path/core";
import { serviceLogFile } from "@plugins/infra/plugins/launcher/plugins/gateway-logs/data-dirs";
import { relativeToDataRoot } from "@plugins/infra/plugins/paths/core";
import { pgScratchClusterDir } from "../../data-dirs";
import { resolveClusterDir } from "./cluster-dir";
import {
  PG_DIR,
  PG_LEGACY_LOG_FILE,
  PG_LOG_FILE,
  PG_PORT,
  PG_SERVICE_NAME,
  PG_SOCKET_DIR,
} from "./paths";

/**
 * Where one cluster lives on this host: its directory (data dir pointer,
 * lifecycle lock, its PgBouncer's files), the socket dir it listens in, the
 * gateway service that supervises it and the log channel it writes.
 *
 * Both clusters listen on the SAME port number (`PG_PORT`), each in its own
 * socket dir: Postgres binds no TCP port, so the port only names the socket
 * file (`.s.PGSQL.<port>`), and a second cluster needs no port of its own.
 */
export interface PgClusterLayout {
  readonly cluster: DatabaseCluster;
  readonly dir: string;
  readonly socketDir: string;
  readonly port: number;
  readonly serviceName: string;
  readonly logFile: AppPath;
  /** Where a cluster started before the log relay wrote its log (the durable one only). */
  readonly legacyLogFile: AppPath | null;
}

/** The scratch cluster's service name in the gateway's supervisor (`database.json`). */
export const PG_SCRATCH_SERVICE_NAME = "postgres-scratch";

const PG_SCRATCH_DIR = pgScratchClusterDir.path;

/** The layout of `cluster` on this host. */
export function pgClusterLayout(cluster: DatabaseCluster): PgClusterLayout {
  switch (cluster) {
    case "durable":
      return {
        cluster,
        dir: PG_DIR,
        socketDir: PG_SOCKET_DIR,
        port: PG_PORT,
        serviceName: PG_SERVICE_NAME,
        logFile: PG_LOG_FILE,
        legacyLogFile: PG_LEGACY_LOG_FILE,
      };
    case "scratch":
      return {
        cluster,
        dir: PG_SCRATCH_DIR,
        socketDir: joinAppPath(PG_SCRATCH_DIR, "socket"),
        port: PG_PORT,
        serviceName: PG_SCRATCH_SERVICE_NAME,
        logFile: serviceLogFile(PG_SCRATCH_SERVICE_NAME),
        legacyLogFile: null,
      };
  }
}

/**
 * The cluster a start script was asked to run (`--cluster <name>` on its
 * argv, as `database.json` spells the service's start command): `durable`
 * when absent, which is every start command written before the split.
 */
export function clusterFromArgv(argv: readonly string[]): DatabaseCluster {
  const at = argv.indexOf("--cluster");
  if (at < 0) return "durable";
  const value = argv[at + 1];
  if (value === "durable" || value === "scratch") return value;
  throw new Error(
    `--cluster must be "durable" or "scratch", got ${JSON.stringify(value)}`,
  );
}

/**
 * The scratch cluster's postmaster pidfile under an arbitrary install root
 * (the twin of `pgPostmasterPidFile`, through that root's pointer), or null
 * when the root has no scratch cluster: what stops it before the root moves.
 */
export async function scratchPostmasterPidFile(
  root: AppPath,
): Promise<AppPath | null> {
  const dir = joinAppPath(root, relativeToDataRoot(pgScratchClusterDir));
  const cluster = await resolveClusterDir(dir);
  if (cluster.kind === "none") return null;
  // The real `data-pg<N>` under the root's dir (a postmaster's pidfile is in
  // its real data dir, never through the pointer).
  const dataDirName = cluster.dataDir.slice(
    cluster.dataDir.lastIndexOf("/") + 1,
  );
  return joinAppPath(dir, dataDirName, "postmaster.pid");
}

/** The scratch cluster's PgBouncer pidfile under an arbitrary install root. */
export function scratchPgbouncerPidFile(root: AppPath): AppPath {
  return joinAppPath(
    root,
    relativeToDataRoot(pgScratchClusterDir, "pgbouncer.pid"),
  );
}
