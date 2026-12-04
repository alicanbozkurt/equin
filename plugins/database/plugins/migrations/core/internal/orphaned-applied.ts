import {
  migrationClaimId,
  parseMigration,
  snapshotLineage,
  supersededHashes,
} from "@plugins/database/plugins/migrations/plugins/phases/core";

// Orphaned branch migrations: what a database applied that this branch's files
// can no longer account for, and that only this branch could have put there.
//
// The runner sees the same ledger and files at boot and cannot tell the two
// reasons a ledger hash has no file apart, because it has no git: the branch
// is BEHIND main (main's newer migration, inherited through the fork —
// harmless) or the branch REWROTE a migration of its own its database had
// applied (a reset whose regenerated file could not prove it supersedes the
// deleted one — the database keeps their effects and the new file redoes them,
// so the boot fails). A process with git can: the published set is exactly
// the first case. What is left is the second, which `./equin build` answers by
// re-forking the worktree's database from main before its backend boots.
// See database/migrations/CLAUDE.md → **Supersession**.

/** A ledger row this branch's files cannot account for. */
export interface OrphanedMigration {
  /** The applied file's content hash (the ledger key). */
  hash: string;
  /** The file name it was applied under. */
  file: string;
}

/** What the build does about a database's orphaned migrations. */
export type OrphanedMigrationsVerdict =
  /** Every applied hash is accounted for. */
  | { kind: "clean" }
  /**
   * Orphans, but no pending schema migration would redo DDL over them (a
   * built-then-deleted data migration, a re-stamped merge node): the runner
   * only logs them, so the database is kept. Worth a warning, never a re-fork.
   */
  | { kind: "harmless"; orphaned: OrphanedMigration[] }
  /**
   * Orphans AND a pending branch-local schema migration with DDL — the boot
   * that applies it would redo what the orphans left: re-fork from main.
   */
  | { kind: "refork"; orphaned: OrphanedMigration[]; pending: string[] };

export interface OrphanedMigrationsInput {
  /** The database's ledger: hash → the file name it was applied under. */
  applied: ReadonlyMap<string, string>;
  /** The data dir's migrations, with their text. */
  files: readonly { file: string; sqlText: string }[];
  /** Basenames on any `main` this checkout knows of. */
  published: ReadonlySet<string>;
  /**
   * The hashes main's own database applied — what a re-fork copies. A hash
   * there is never an orphan, published or not (a main built from an
   * uncommitted or rewound migration): a re-fork would bring it back, and
   * every build would re-fork again.
   */
  mainApplied: ReadonlySet<string>;
}

const FILE_HASH_RE = /^\d{8}_\d{6}_([0-9a-f]{8})__.+\.sql$/;

/**
 * The applied migrations that are orphaned on this branch: in `applied` and
 *
 * - not a file in `files`;
 * - not in any file's supersedes lineage (inherited `<-` lines included);
 * - not published (a published hash missing here means the branch is behind);
 * - not in main's own ledger (`mainApplied`: a re-fork cannot remove it);
 * - not the same migration under a new hash: a file on disk with the ledger
 *   file's claim id (`<ts>__<slug>`) is a branch-local data migration the
 *   build re-hashed after an edit, which the runner re-applies on purpose.
 *
 * Pure. Throws when a file on disk does not parse (`parseMigration`): a
 * malformed file is a fault, never "supersedes nothing".
 */
export function orphanedAppliedMigrations(
  input: OrphanedMigrationsInput,
): OrphanedMigration[] {
  const onDisk = new Set<string>();
  const claimIds = new Set<string>();
  const superseded = new Set<string>();
  for (const { file, sqlText } of input.files) {
    const hash = FILE_HASH_RE.exec(file)?.[1];
    if (hash === undefined) continue;
    onDisk.add(hash);
    claimIds.add(migrationClaimId(file));
    const parsed = parseMigration(sqlText);
    if (parsed.kind === "phased" && parsed.supersedes !== null) {
      for (const h of supersededHashes(parsed.supersedes)) superseded.add(h);
    }
  }
  const publishedHashes = hashesOf(input.published);
  const orphaned: OrphanedMigration[] = [];
  for (const [hash, file] of input.applied) {
    if (onDisk.has(hash) || superseded.has(hash)) continue;
    if (publishedHashes.has(hash) || input.mainApplied.has(hash)) continue;
    if (FILE_HASH_RE.test(file) && claimIds.has(migrationClaimId(file)))
      continue;
    orphaned.push({ hash, file });
  }
  return orphaned.sort((a, b) => a.file.localeCompare(b.file));
}

/**
 * The branch-local schema migrations on disk the database has not applied
 * that carry DDL of their own — what the next boot would run, and so what
 * could redo an orphan's effects. A schema migration is one with a snapshot
 * header (a branch-local file is never a pre-cutover legacy one); a merge node
 * (empty sections) and an adoption file (no header) run no DDL and are left
 * out, as is every data migration.
 */
export function pendingBranchSchemaMigrations(
  input: Pick<OrphanedMigrationsInput, "applied" | "files" | "published">,
): string[] {
  const pending: string[] = [];
  for (const { file, sqlText } of input.files) {
    const hash = FILE_HASH_RE.exec(file)?.[1];
    if (hash === undefined) continue;
    if (input.applied.has(hash) || input.published.has(file)) continue;
    if (snapshotLineage(sqlText) === null) continue;
    const parsed = parseMigration(sqlText);
    const hasDdl =
      parsed.kind === "legacy"
        ? parsed.sql.trim() !== ""
        : parsed.expand.trim() !== "" || parsed.contract.trim() !== "";
    if (hasDdl) pending.push(file);
  }
  return pending.sort();
}

/**
 * The build's verdict on a database: re-fork only when it has orphans AND a
 * pending branch-local schema migration would redo DDL over them. Pure.
 */
export function judgeOrphanedMigrations(
  input: OrphanedMigrationsInput,
): OrphanedMigrationsVerdict {
  const orphaned = orphanedAppliedMigrations(input);
  if (orphaned.length === 0) return { kind: "clean" };
  const pending = pendingBranchSchemaMigrations(input);
  if (pending.length === 0) return { kind: "harmless", orphaned };
  return { kind: "refork", orphaned, pending };
}

function hashesOf(files: Iterable<string>): Set<string> {
  const hashes = new Set<string>();
  for (const file of files) {
    const hash = FILE_HASH_RE.exec(file)?.[1];
    if (hash !== undefined) hashes.add(hash);
  }
  return hashes;
}
