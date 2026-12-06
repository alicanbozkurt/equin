import { namespaceClusterSync } from "@plugins/database/core";
import { join } from "node:path";
import { drizzle } from "drizzle-orm/node-postgres";
import {
  databaseExists,
  openShortLivedClient,
} from "@plugins/database/plugins/admin/server";
import { MIGRATIONS_DATA_DIR } from "@plugins/database/plugins/migrations/core";
import { listMigrationFiles } from "@plugins/database/plugins/migrations/machine";
import { pendingMigrationFiles } from "@plugins/database/plugins/migrations/server";
import { CLI_NAME } from "@plugins/framework/plugins/cli/plugins/cli-name/core";
import {
  asAppPath,
  type AppPath,
} from "@plugins/infra/plugins/host-fs/plugins/user-path/core";
import { gatewayPortSync } from "@plugins/infra/plugins/launcher/plugins/gateway-port/data-dirs";
import { asNamespace } from "@plugins/infra/plugins/namespace/core";
import { checkoutNamespace } from "@plugins/infra/plugins/paths/core";
import {
  BackendHoldError,
  restartBackend,
} from "@plugins/infra/plugins/worktree/plugins/backend-hold/server";

// The tests that drive a checkout's own database (the `worktree-db` harness,
// and every suite reaching `db`) run against whatever schema that database
// holds. A database is set up for a checkout's code only by its owner — the
// serving backend, at boot (`database`'s schema layer) — so it holds the
// migrations of the code its backend last booted, not of the code under test.
// On 2026-12-01 a push rebased onto a main that added `task_handoffs`; the
// worktree's database still had its last build's schema, take.test.ts failed
// with `relation "task_handoffs" does not exist`, and the gate blamed the
// change (task-1796166527-kvarst). The gate therefore never runs tests on a
// database missing a migration of the code it runs.

/** Whether a checkout's database holds every migration of its code. */
export type SchemaState =
  | { readonly kind: "matches" }
  /** The ledger lacks these files of the checkout's code (in plan order). */
  | { readonly kind: "behind"; readonly pending: readonly string[] }
  /** The checkout has no database: nothing for a test to run against. */
  | { readonly kind: "no-database"; readonly database: string };

/**
 * One read of `checkout`'s database ledger against the migration files in
 * `checkout`'s own tree (`pendingMigrationFiles`, the check the boot's
 * verifier makes): no lock beyond ACCESS SHARE on the ledger, no DDL.
 */
export async function schemaStateOf(checkout: AppPath): Promise<SchemaState> {
  const database = await checkoutNamespace(checkout);
  const cluster = namespaceClusterSync(database);
  if (!(await databaseExists(cluster, database)))
    return { kind: "no-database", database };
  const migrations = await listMigrationFiles(
    asAppPath(join(checkout, MIGRATIONS_DATA_DIR)),
  );
  const pool = await openShortLivedClient(cluster, database);
  try {
    const pending = await pendingMigrationFiles(drizzle(pool), migrations);
    return pending.length === 0
      ? { kind: "matches" }
      : { kind: "behind", pending };
  } finally {
    await pool.end();
  }
}

export function describePending(pending: readonly string[]): string {
  const shown = pending.slice(0, 3).join(", ");
  return `${pending.length} migration(s) (${shown}${pending.length > 3 ? ", …" : ""})`;
}

/** Whether the worktree's database could be set up for HEAD's code. */
export type WorktreeSchema = { ok: true } | { ok: false; why: string };

/**
 * Set the worktree's database up for HEAD's code before its tests run, the
 * one way a database is set up: its owner's boot. A database missing
 * migrations of HEAD (the push rebased onto a main that added some, or the
 * branch's own were never built) gets a deploy start of the checkout's
 * backend (`restartBackend` — `./equin build`'s restart step, without the
 * build): it boots HEAD's code from this checkout, its schema layer applies
 * them as the database's owner (the last contract deferred, as on every
 * boot) and it takes over only once that committed. Never the migration
 * runner from here: the gate does not own a database a backend serves.
 *
 * Whatever the restart answered, a second ledger read decides: refused only
 * when the migrations are still missing then (never built, gateway down,
 * HEAD's backend failing to boot here, or a boot slower than the bound).
 */
export async function settleWorktreeSchema(
  root: AppPath,
): Promise<WorktreeSchema> {
  const before = await schemaStateOf(root);
  if (before.kind === "matches") return { ok: true };
  if (before.kind === "no-database") {
    // Nothing to set up, and nothing to refuse yet: most pushes run no suite
    // that needs it. One that does fails here and is said to, below.
    console.log(
      `Test gate: this checkout has no database ("${before.database}") — tests that drive it fail for want of one (./${CLI_NAME} db fork makes it).`,
    );
    return { ok: true };
  }
  const ns = await checkoutNamespace(root);
  console.log(
    `Test gate: this checkout's database lacks ${describePending(before.pending)} of the code being pushed — ` +
      `restarting its backend on that code, so its boot applies them before the tests run.`,
  );
  // Whatever the restart answered, the ledger decides: a boot that answered
  // late or with an ambiguous 500 (the gateway's readiness bound under load)
  // may still have committed the layer, and one that answered ok must have.
  let restartIssue: string | null = null;
  try {
    const r = await restartBackend(asNamespace(ns), gatewayPortSync());
    if (r.kind === "gateway-down")
      restartIssue =
        "the gateway did not answer, so no backend runs to apply them — the gateway is the user's to start (`./" +
        CLI_NAME +
        " start`); ask them";
    else if (r.kind === "not-registered")
      restartIssue = `no backend of this checkout is registered (it was never built) to apply them — run ./${CLI_NAME} build, then push again`;
    else if (r.kind === "timed-out")
      restartIssue = `its backend, restarted on the code being pushed, did not answer within ${Math.round(r.afterMs / 1000)} s — the host may be loaded; push again, or run ./${CLI_NAME} build to see its boot`;
  } catch (err) {
    if (!(err instanceof BackendHoldError)) throw err;
    restartIssue =
      `its backend, restarted on the code being pushed to apply them, did not boot: ${err.message}\n` +
      `Run ./${CLI_NAME} build to see why (a migration that cannot apply to this checkout's own database, ` +
      `e.g. a lineage it cannot follow, is fixed by ./${CLI_NAME} db fork --replace)`;
  }
  const after = await schemaStateOf(root);
  if (after.kind === "matches") {
    if (restartIssue !== null)
      console.log(
        `Test gate: the database now holds them, though the restart reported: ${restartIssue}`,
      );
    return { ok: true };
  }
  return {
    ok: false,
    why:
      restartIssue ??
      (after.kind === "behind"
        ? `its backend restarted on the code being pushed, yet the database still lacks ${describePending(after.pending)}.`
        : `its database "${after.database}" is gone after its backend restarted.`),
  };
}
