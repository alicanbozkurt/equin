import type { DatabaseCluster } from "@plugins/database/plugins/embedded/core";
import {
  joinAppPath,
  type AppPath,
} from "@plugins/infra/plugins/host-fs/plugins/user-path/core";
import { pgClusterLayout } from "@plugins/database/plugins/embedded/server";
import { pgScratchClusterDir } from "@plugins/database/plugins/embedded/data-dirs";
import { serviceLogFile } from "@plugins/infra/plugins/launcher/plugins/gateway-logs/data-dirs";
import {
  PGBOUNCER_CONFIG_FILE,
  PGBOUNCER_LEGACY_LOG_FILE,
  PGBOUNCER_LOG_FILE,
  PGBOUNCER_PID_FILE,
  PGBOUNCER_PORT,
  PGBOUNCER_SERVICE_NAME,
  PGBOUNCER_SOCKET_DIR,
  PGBOUNCER_USERLIST_FILE,
} from "../../shared";

/**
 * One PgBouncer per cluster, each beside its cluster: its files in the
 * cluster's directory, listening on the same port number (`PGBOUNCER_PORT`)
 * in the cluster's own socket dir — so the scratch one needs no port of its
 * own, and each routes every database (`*`) to its own cluster only.
 *
 * Why not one PgBouncer routing by database: PgBouncer can name a database
 * only literally, so the durable set would be a list kept in step with the
 * catalog by every process that creates one; and its per-user
 * `max_user_connections` would then span two clusters. One per cluster keeps
 * `* = <its cluster>` and budgets each cluster's lanes against that cluster
 * alone (`assertLaneBudget`).
 */
export interface PgbouncerLayout {
  readonly cluster: DatabaseCluster;
  /** The cluster's socket dir: Postgres's socket and PgBouncer's. */
  readonly socketDir: string;
  readonly pgPort: number;
  readonly listenPort: number;
  readonly configFile: string;
  readonly userlistFile: string;
  readonly pidFile: string;
  readonly logFile: AppPath;
  /** Where a PgBouncer started before the log relay wrote its log (the durable one only). */
  readonly legacyLogFile: AppPath | null;
  readonly serviceName: string;
}

/** The scratch cluster's PgBouncer's service name in the gateway's supervisor. */
export const PGBOUNCER_SCRATCH_SERVICE_NAME = "pgbouncer-scratch";

const PG_SCRATCH_DIR = pgScratchClusterDir.path;

export function pgbouncerLayout(cluster: DatabaseCluster): PgbouncerLayout {
  const pg = pgClusterLayout(cluster);
  switch (cluster) {
    case "durable":
      return {
        cluster,
        socketDir: PGBOUNCER_SOCKET_DIR,
        pgPort: pg.port,
        listenPort: PGBOUNCER_PORT,
        configFile: PGBOUNCER_CONFIG_FILE,
        userlistFile: PGBOUNCER_USERLIST_FILE,
        pidFile: PGBOUNCER_PID_FILE,
        logFile: PGBOUNCER_LOG_FILE,
        legacyLogFile: PGBOUNCER_LEGACY_LOG_FILE,
        serviceName: PGBOUNCER_SERVICE_NAME,
      };
    case "scratch":
      return {
        cluster,
        socketDir: pg.socketDir,
        pgPort: pg.port,
        listenPort: PGBOUNCER_PORT,
        configFile: joinAppPath(PG_SCRATCH_DIR, "pgbouncer.ini"),
        userlistFile: joinAppPath(PG_SCRATCH_DIR, "userlist.txt"),
        pidFile: joinAppPath(PG_SCRATCH_DIR, "pgbouncer.pid"),
        logFile: serviceLogFile(PGBOUNCER_SCRATCH_SERVICE_NAME),
        legacyLogFile: null,
        serviceName: PGBOUNCER_SCRATCH_SERVICE_NAME,
      };
  }
}
