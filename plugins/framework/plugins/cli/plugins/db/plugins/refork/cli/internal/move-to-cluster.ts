import { namespaceClusterSync } from "@plugins/database/core";
import {
  databaseExists,
  distinctClusters,
  moveDatabase,
} from "@plugins/database/plugins/admin/server";
import { gatewayPortSync } from "@plugins/infra/plugins/launcher/plugins/gateway-port/data-dirs";
import type { Namespace } from "@plugins/infra/plugins/namespace/core";
import { holdBackendDown } from "@plugins/infra/plugins/worktree/plugins/backend-hold/server";
import type { HeldBackend } from "@plugins/infra/plugins/worktree/plugins/backend-hold/core";

/**
 * Move `ns`'s database into its own cluster (`namespaceClusterSync`, decision
 * D46) when it is still in another — a worktree forked before the host's
 * databases were split, built for the first time on code that reads the
 * split. Its backend (the previous build's code, which reached the database
 * where it was) is stopped and held down first, and stays held when this
 * returns: the build's restart starts it on the moved database.
 *
 * `null` when there was nothing to move (the database is where it belongs,
 * or nowhere).
 */
export async function moveToOwnCluster(
  ns: Namespace,
): Promise<HeldBackend | null> {
  const own = namespaceClusterSync(ns);
  for (const cluster of await distinctClusters()) {
    if (cluster === own || !(await databaseExists(cluster, ns))) continue;
    const held = await holdBackendDown(ns, gatewayPortSync(), {
      reason: `Moving "${ns}"'s database into the ${own} cluster`,
    });
    console.log(
      `Moving "${ns}"'s database from the ${cluster} cluster to the ${own} one (its backend is held down until this build restarts it)...`,
    );
    await moveDatabase(held, cluster);
    return held;
  }
  return null;
}
