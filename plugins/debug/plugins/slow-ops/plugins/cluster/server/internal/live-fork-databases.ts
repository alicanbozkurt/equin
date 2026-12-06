import { namespaceCluster } from "@plugins/database/core";
import { listDatabasesByCluster } from "@plugins/database/plugins/admin/server";
import { listAttempts } from "@plugins/tasks/plugins/tasks-core/server";
import {
  asNamespace,
  MAIN_WORKTREE_NAME,
} from "@plugins/infra/plugins/namespace/core";

// A fork DB is only worth scanning if its attempt is still live: the host
// accumulates 1000+ finished worktree forks (most without even a `slow_ops`
// table), so blindly fanning out over every database in `listDatabases()` opens
// a thousand pools to surface a handful of error rows. We restrict the fan-out
// to the main DB plus forks whose attempt is active or created in the last 24h.
const RECENT_FORK_WINDOW_MS = 24 * 60 * 60 * 1000;

export async function listLiveForkDatabases(now: number): Promise<string[]> {
  const [databases, attempts] = await Promise.all([
    listDatabasesByCluster(),
    listAttempts(),
  ]);
  const relevant = new Set<string>();
  // Each name in its namespace's cluster (decision D46): main's durable, an
  // attempt's scratch. A reader opens it with `namespaceCluster` too.
  if (databases.durable.has(MAIN_WORKTREE_NAME))
    relevant.add(MAIN_WORKTREE_NAME);
  for (const a of attempts) {
    if (!databases[await namespaceCluster(asNamespace(a.id))].has(a.id))
      continue;
    const live = a.active || now - a.createdAt.getTime() < RECENT_FORK_WINDOW_MS;
    if (live) relevant.add(a.id);
  }
  return [...relevant];
}
