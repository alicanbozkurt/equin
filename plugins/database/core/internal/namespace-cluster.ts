import type { DatabaseCluster } from "@plugins/database/plugins/embedded/core";
import {
  MAIN_WORKTREE_NAME,
  namespaceParts,
  type Namespace,
} from "@plugins/infra/plugins/namespace/core";
import { runtimeNamespace } from "@plugins/infra/plugins/runtime-identity/core";
import {
  isCompositionNamespace,
  isCompositionNamespaceSync,
} from "@plugins/infra/plugins/paths/core";

/**
 * The cluster a namespace's database lives in, from the kind of checkout the
 * namespace serves (decision D46) — the one rule every reader of a
 * namespace's database goes through, never a pattern over a database name:
 *
 * - main's namespace, and a composition served from main (`sonata`): the app's
 *   own data → `durable`.
 * - any checkout's own app (`att-…`, a hand-made checkout) and a composition
 *   on a checkout (`sonata.att-…`): a copy → `scratch`.
 *
 * A single label is either the main composition on a checkout of that name or
 * that composition on main (`namespaceFor` elides either way), and the name
 * cannot tell which. Provenance can: a composition's namespace carries the
 * marker its first build stamps before anything else of it exists
 * (`worktreeArtifacts.compositionMarker`), a checkout's own never does. A pair
 * always names a checkout.
 *
 * What is not a namespace's database (a test-pool member, the maintenance
 * `postgres` database) states its cluster where it is made.
 */
export async function namespaceCluster(
  ns: Namespace,
): Promise<DatabaseCluster> {
  return nameCluster(ns) ?? remembered(ns, await isCompositionNamespace(ns));
}

/** {@link namespaceCluster}, holding the thread: CLI / check / bin only. */
export function namespaceClusterSync(ns: Namespace): DatabaseCluster {
  return nameCluster(ns) ?? remembered(ns, isCompositionNamespaceSync(ns));
}

/** What the name alone decides: main, and a pair (always on a checkout). */
function nameCluster(ns: Namespace): DatabaseCluster | null {
  if (ns === MAIN_WORKTREE_NAME) return "durable";
  if (namespaceParts(ns).kind === "pair") return "scratch";
  if (knownCompositions.has(ns)) return "durable";
  return null;
}

// Only a "yes" is kept: a marker, once stamped, stays for the namespace's
// life, while a composition asked about before its first build stamps one
// must still be found once it does.
const knownCompositions = new Set<Namespace>();

function remembered(ns: Namespace, composition: boolean): DatabaseCluster {
  if (!composition) return "scratch";
  knownCompositions.add(ns);
  return "durable";
}

/** The rule over a given marker probe — pure, for a test. */
export function clusterOf(
  ns: Namespace,
  isComposition: (ns: Namespace) => boolean,
): DatabaseCluster {
  if (ns === MAIN_WORKTREE_NAME) return "durable";
  if (namespaceParts(ns).kind === "pair") return "scratch";
  return isComposition(ns) ? "durable" : "scratch";
}

// ── This process's own database's cluster ──────────────────────────────────
//
// The driver dials it on every new connection, synchronously, so it is
// resolved once — asynchronously, with the config, by the driver's `ready()`
// (and the `bun test` preload) — and read from memory after.
let runtimeCluster: Promise<DatabaseCluster> | null = null;
let loadedCluster: DatabaseCluster | null = null;

/** Resolve the runtime namespace's cluster, once per process. */
export function loadRuntimeCluster(): Promise<DatabaseCluster> {
  runtimeCluster ??= namespaceCluster(runtimeNamespace()).then(
    (c) => {
      loadedCluster = c;
      return c;
    },
    (err: unknown) => {
      // Not kept: a failed read is retried by the next caller, never cached.
      runtimeCluster = null;
      throw err;
    },
  );
  return runtimeCluster;
}

/** The runtime namespace's cluster, once {@link loadRuntimeCluster} resolved it; a throw before (a boot-order bug). */
export function loadedRuntimeCluster(): DatabaseCluster {
  if (loadedCluster === null)
    throw new Error(
      "[database] this process's database cluster is not resolved yet: " +
        "await loadRuntimeCluster() first (the database driver does in ready()).",
    );
  return loadedCluster;
}

/**
 * A database as an admin operation addresses it: the cluster it lives in and
 * its name. Neither half is derivable from the other — a test database, a
 * fork's temp or the maintenance `postgres` exist in either cluster — so an
 * operation that reaches a database by name takes both.
 */
export interface DatabaseRef {
  readonly cluster: DatabaseCluster;
  readonly name: string;
}

/** A namespace's own database: named after it, in its cluster (`namespaceCluster`). */
export async function namespaceDatabase(ns: Namespace): Promise<DatabaseRef> {
  return { cluster: await namespaceCluster(ns), name: ns };
}

/** {@link namespaceDatabase}, holding the thread: CLI / check / bin only. */
export function namespaceDatabaseSync(ns: Namespace): DatabaseRef {
  return { cluster: namespaceClusterSync(ns), name: ns };
}
