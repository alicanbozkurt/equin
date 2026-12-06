import {
  namespaceDatabaseSync,
  type DatabaseRef,
} from "@plugins/database/core";
import type { Namespace } from "@plugins/infra/plugins/namespace/core";
import { resolve } from "node:path";
import { drizzle } from "drizzle-orm/node-postgres";
import {
  judgeOrphanedMigrations,
  MIGRATIONS_DATA_DIR,
  publishedMigrationBasenames,
} from "@plugins/database/plugins/migrations/core";
import type {
  OrphanedMigration,
  OrphanedMigrationsVerdict,
} from "@plugins/database/plugins/migrations/core";
import {
  isMigrationFileName,
  readAppliedMigrations,
} from "@plugins/database/plugins/migrations/server";
import { openShortLivedClient } from "@plugins/database/plugins/admin/server";
import { LEGACY_IDS } from "@plugins/framework/plugins/product-name/core";
import type { AppPath } from "@plugins/infra/plugins/host-fs/plugins/user-path/core";
import {
  readdirSync,
  readFileSync,
} from "@plugins/packages/plugins/timed-fs/core";

// The build's orphaned-migration read: what the checkout's own database
// applied that this branch's migration files can no longer account for, and
// that only this branch could have put there (`orphanedAppliedMigrations`,
// database/migrations core — the published set tells "the branch is behind
// main" apart, which the runner, having no git, cannot).
//
// The case it exists for (2026-12-01, 2026-12-04): a branch migration built
// into the worktree's database, then `schema.ts` changed (or main moved) and
// `--reset-migration` regenerated the delta under a new hash with no
// `supersedes` header — the reset could not prove the database already held
// it. The next boot redid the deleted file's DDL over what it had left
// (`relation "mail_invites" already exists`) and the build failed after a
// warning that told the agent to re-fork by hand. Read AFTER stage 2
// (migration generation) — the files it judges are the ones the backend this
// build restarts will plan from — and before the checks, which read the same
// database; `run.ts` re-forks it there when the answer is not empty.

/**
 * The verdict on `database` (the checkout's own): its orphaned branch
 * migrations — judged against the migration files on disk in `root`, the
 * published set and main's own ledger (what a re-fork copies, read-only) —
 * and whether a pending branch schema migration would redo them, which is
 * the one case a re-fork is for (`judgeOrphanedMigrations`).
 */
export async function judgeDatabaseMigrations(
  root: AppPath,
  database: Namespace,
): Promise<OrphanedMigrationsVerdict> {
  const dataDir = resolve(root, MIGRATIONS_DATA_DIR);
  const files = readdirSync(dataDir)
    .filter(isMigrationFileName)
    .map((file) => ({
      file,
      sqlText: readFileSync(resolve(dataDir, file), "utf8"),
    }));
  const published = await publishedMigrationBasenames(root);
  const applied = await readLedger(namespaceDatabaseSync(database));
  // Main's database: the durable cluster's (decision D46).
  const mainApplied = new Set(
    (
      await readLedger({ cluster: "durable", name: LEGACY_IDS.pgBaseDatabase })
    ).keys(),
  );
  return judgeOrphanedMigrations({ applied, files, published, mainApplied });
}

// One database's ledger, read-only (`readAppliedMigrations` runs SELECTs only,
// and no ledger table is an empty map) on a pool of its own.
async function readLedger(
  database: DatabaseRef,
): Promise<ReadonlyMap<string, string>> {
  const pool = await openShortLivedClient(database.cluster, database.name);
  try {
    return await readAppliedMigrations(drizzle(pool));
  } finally {
    await pool.end();
  }
}

/** Which applied files are orphaned, and what that means. */
export function describeOrphanedMigrations(
  database: string,
  orphaned: readonly OrphanedMigration[],
): string {
  return (
    `Database "${database}" applied ${orphaned.length === 1 ? "a migration" : `${orphaned.length} migrations`} this branch no longer has, ` +
    `none of them on main (its refs or its database) and none superseded by a file here:\n` +
    orphaned.map((o) => `  ${o.file} (hash ${o.hash})`).join("\n")
  );
}
