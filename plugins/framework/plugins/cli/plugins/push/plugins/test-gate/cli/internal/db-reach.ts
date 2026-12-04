import type { RepoSnapshot } from "@plugins/framework/plugins/tooling/core";
import {
  buildModuleGraph,
  NO_OUTSIDE_FILES,
  type RecordStore,
} from "@plugins/plugin-meta/plugins/plugin-records/core";

/**
 * The module every suite reaches the checkout's own database through: `db`
 * (the database plugin's forwarding Proxy over the host's driver, which the
 * bun preload provides). `worktreeDbScenario` drives it too. A suite whose
 * closure does not load it cannot query the worktree database: a
 * `createTestDb` throwaway is a leased pool member set up by the fixture
 * itself, and the suites that open a named database (`openShortLivedClient`)
 * name their own.
 */
export const WORKTREE_DB_MODULE = "plugins/database/server/internal/driver.ts";

/** Whether the tests a run would make can drive the checkout's database. */
export type WorktreeDbReach =
  | { readonly kind: "none" }
  /** The import chain from a test file to {@link WORKTREE_DB_MODULE}. */
  | { readonly kind: "reaches"; readonly chain: readonly string[] };

/**
 * Whether any of `files` loads {@link WORKTREE_DB_MODULE} — static and
 * dynamic imports both, type-position-only ones included (a bun suite often `await import`s its subject after
 * mocking), over `snapshot`'s module graph (the one `testDigests` grew from
 * the same snapshot and store, so this walks nothing new).
 *
 * Only such a run needs the database set up for its code: a push whose tests
 * never touch it (a guard, a check, a CLI helper) must not wait on — or be
 * refused for — a schema it does not read. On 12-04 three pushes from
 * worktrees never built were refused for that, one over a single guard
 * test (task-1796417536-ht7b21).
 *
 * Blind spot, as the digest's: a process a test spawns (an `./equin` child)
 * can reach the database without the test file's closure loading `db`.
 */
export async function worktreeDbReach(
  snapshot: RepoSnapshot,
  store: RecordStore,
  files: readonly string[],
): Promise<WorktreeDbReach> {
  // No flaw: a path is how the graph names a module. A rename must fail
  // here, never make every suite look database-free.
  if (!snapshot.has(WORKTREE_DB_MODULE))
    throw new Error(
      `Test gate: ${WORKTREE_DB_MODULE} is not in the checkout — the module that gives tests the worktree database moved; update WORKTREE_DB_MODULE (push/test-gate/cli/internal/db-reach.ts).`,
    );
  const graph = await buildModuleGraph(
    { snapshot, store, readOutside: NO_OUTSIDE_FILES },
    files,
  );
  // Every module bun can load for them: static imports (a type-position-only
  // one included — bun still evaluates it) and dynamic ones, the reach their
  // digests key on. Breadth-first, so the chain named is a shortest one.
  const from = new Map<string, string | null>(files.map((f) => [f, null]));
  const queue = [...files];
  for (let k = 0; k < queue.length; k++) {
    const m = queue[k]!;
    if (m === WORKTREE_DB_MODULE) {
      const chain: string[] = [];
      for (let at: string | null = m; at !== null; at = from.get(at)!)
        chain.unshift(at);
      return { kind: "reaches", chain };
    }
    const node = graph.modules.get(m)!;
    for (const next of [...node.staticDeps, ...node.dynamicDeps])
      if (!from.has(next)) {
        from.set(next, m);
        queue.push(next);
      }
  }
  return { kind: "none" };
}
