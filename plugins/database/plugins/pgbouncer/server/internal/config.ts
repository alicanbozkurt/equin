import type { DatabaseCluster } from "@plugins/database/plugins/embedded/core";
import {
  MAX_CONNECTIONS,
  PG_USER,
} from "@plugins/database/plugins/embedded/server";
import { renderPgbouncerConfig, type PgbouncerConfigFiles } from "../../core";
import { pgbouncerLayout } from "./layout";

/**
 * This machine's config for `cluster`'s PgBouncer, rendered from the lane
 * table over that PgBouncer's paths. The one rendering both writers use — the
 * start script and the backend's converge (`database/pgbouncer#machine`) — so
 * they always agree.
 */
export function pgbouncerConfigFiles(
  cluster: DatabaseCluster,
): PgbouncerConfigFiles {
  const layout = pgbouncerLayout(cluster);
  return renderPgbouncerConfig({
    baseUser: PG_USER,
    // PgBouncer and its Postgres share one socket dir.
    socketDir: layout.socketDir,
    pgPort: layout.pgPort,
    listenPort: layout.listenPort,
    userlistFile: layout.userlistFile,
    pidFile: layout.pidFile,
    logFile: layout.logFile,
    // Both clusters have the same max_connections (`database/embedded`).
    maxConnections: MAX_CONNECTIONS,
  });
}
