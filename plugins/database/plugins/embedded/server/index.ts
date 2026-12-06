import type { ServerPluginDefinition } from "@plugins/framework/plugins/server-core/core";

export {
  MAX_CONNECTIONS,
  clusterDir,
  clusterMajor,
  PG_DIR,
  PG_LOG_FILE,
  PG_PORT,
  PG_SERVICE_NAME,
  PG_SOCKET_DIR,
  PG_USER,
  pgPostmasterPidFile,
  PG_BASE_DATABASE,
  PG_MAJOR,
  PG_MAJOR_DECLARATION_PATH,
  parsePgMajorDeclaration,
  dataDirName,
  ensureSymlinks,
  postmasterPidFileOf,
  readClusterMajor,
  resolveClusterDir,
  serverMajor,
  takeClusterLifecycleLock,
  writeClusterPointer,
  clusterFromArgv,
  pgClusterLayout,
  PG_SCRATCH_SERVICE_NAME,
  scratchPgbouncerPidFile,
  scratchPostmasterPidFile,
  type ClusterDir,
  type ClusterLifecycleLock,
  type PgClusterLayout,
} from "../shared";

// Server side has nothing to register — the embedded PG cluster is owned
// by the gateway. We only ship a server barrel so sibling plugins can
// import paths from `@plugins/database/plugins/embedded/server` (the standard
// cross-plugin grammar).
export default {
  description:
    "Embedded Postgres binaries for the gateway-owned cluster. Provides shared connection constants used by every worktree backend.",
  loadBearing: true,
} satisfies ServerPluginDefinition;
