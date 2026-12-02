import { defineFileWatcher } from "@plugins/infra/plugins/file-watcher/server";
import { serveValue } from "@plugins/network/plugins/live/machine";
import { runTracked } from "@plugins/infra/plugins/runtime-profiler/core";
import {
  PG_DIR,
  PG_MAJOR,
  resolveClusterDir,
} from "@plugins/database/plugins/embedded/server";
import { clusterStatus, type ClusterStatus } from "../../core";
import {
  readBlocked,
  readFailureMark,
  readStatus,
  upgradePaths,
} from "./files";

/**
 * While a tab reads the cluster status: the upgrade's three records and the
 * pointer, followed by name (kqueue on darwin), so a window's every step and
 * its end reach the Database cluster row as they are written.
 */
export const clusterStatusWatcher = defineFileWatcher({
  name: "major-upgrade.cluster-status",
  description:
    "While a tab shows the health report, follows the cluster's upgrade records (status, failure mark, block) and its data-dir pointer, so the Database cluster row moves with an upgrade.",
  writesWhileOpen: true,
});

async function readClusterStatus(): Promise<ClusterStatus> {
  const paths = upgradePaths(PG_DIR);
  const [cluster, status, failure, blocked] = await Promise.all([
    resolveClusterDir(PG_DIR),
    readStatus(paths),
    readFailureMark(paths),
    readBlocked(paths),
  ]);
  return {
    clusterMajor: cluster.kind === "cluster" ? cluster.major : null,
    declaredMajor: PG_MAJOR,
    status,
    failure,
    blocked,
  };
}

export const clusterStatusServed = serveValue(clusterStatus, {
  source: "external",
  changes: "notified",
  loader: () => readClusterStatus(),
  whileSubscribed: async (_params, notify) => {
    const paths = upgradePaths(PG_DIR);
    const watcher = await clusterStatusWatcher.start({
      files: [paths.status, paths.mark, paths.blocked, `${PG_DIR}/current`],
      onChange: () => notify(),
    });
    return () => {
      void runTracked("major-upgrade:cluster-status-watcher-stop", () =>
        watcher.stop(),
      );
    };
  },
});
