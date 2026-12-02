import { join } from "node:path";
import { fileReportFromProcess } from "@plugins/reports/plugins/outbox/plugins/file/core";
import { pgMajorUpgradeFailedReport } from "@plugins/database/plugins/embedded/plugins/major-upgrade/core";
import {
  upgradeReleaseClusterAtBoot,
  type ReleaseBundlePg,
} from "@plugins/database/plugins/embedded/plugins/major-upgrade/machine";

/**
 * Where a release bundle at `bundleRoot` vendors the cluster's binaries
 * (`framework/cli/release`'s staged layout). `bin/launch.ts` points
 * `PG_BIN_DIR` / `PG_PREV_BIN_DIR` at the same two server trees.
 */
export function releaseBundlePg(bundleRoot: string): ReleaseBundlePg {
  return {
    serverBin: join(bundleRoot, "pg", "native", "bin"),
    clientBin: join(bundleRoot, "pg-client", "bin"),
    prevServerBin: join(bundleRoot, "pg-prev", "native", "bin"),
    prevClientBin: join(bundleRoot, "pg-prev", "client", "bin"),
    startBin: join(bundleRoot, "pg", "pg-start"),
  };
}

/**
 * The release boot's PostgreSQL major step, before the gateway starts: when
 * the data dir (which outlives every deploy) is on an older major than this
 * bundle's `pg/`, upgrade it (`major-upgrade`'s `upgradeReleaseClusterAtBoot`:
 * start the old cluster, pre-check, window, leave the cluster running for the
 * gateway to reattach). A failure is reported through the report outbox, as
 * the desktop's `./equin db upgrade` does; a failure that leaves no cluster
 * throws, failing the launch.
 */
export async function upgradeReleaseCluster(opts: {
  bundleRoot: string;
  log: (line: string) => void;
}): Promise<void> {
  await upgradeReleaseClusterAtBoot({
    pg: releaseBundlePg(opts.bundleRoot),
    say: (line) => opts.log(`pg upgrade: ${line}`),
    fileReport: async (report) => {
      const filed = await fileReportFromProcess(
        pgMajorUpgradeFailedReport(report),
      );
      if (filed.outcome !== "written") {
        opts.log(
          `pg upgrade: the failure report was not filed (${filed.outcome})`,
        );
      }
    },
  });
}
