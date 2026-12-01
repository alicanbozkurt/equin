import { createHash } from "node:crypto";
import {
  createTestDb,
  type CreateTestDbOptions,
  type TestDb,
  type TestDbBaseline,
} from "@plugins/database/plugins/db-test-fixture/server/testing";
import { MIGRATIONS_TABLE_NAME } from "@plugins/database/plugins/derived-views/core";
import { MigrationSource } from "@plugins/database/plugins/migrations/server";
import { runMigrations } from "@plugins/database/plugins/migrations/server/testing";

/**
 * Every migration this host's `MigrationSource` lists, as a test-database
 * baseline: applied in one transaction, with no derived layer. Under `bun test`
 * the source is the desktop's (the preload provides the desktop host's
 * services), so this is the committed `data/*.sql`. Keyed by the migrations'
 * hashes, so a pooled database built for another migration set is never
 * reused for this one.
 */
export async function migratedBaseline(): Promise<TestDbBaseline> {
  const migrations = await MigrationSource.get().list();
  const key = createHash("sha256")
    .update(migrations.map((m) => m.hash).join(","))
    .digest("hex")
    .slice(0, 16);
  return {
    key: `migrations:${key}`,
    build: (db) => runMigrations(db, migrations),
    keptTables: [MIGRATIONS_TABLE_NAME],
  };
}

/**
 * `createTestDb` holding the full real schema, exactly what production's
 * migrations create. The only way to migrate a test database: a pooled one
 * that already holds this migration set is reused with its rows cleared.
 */
export async function createMigratedTestDb(
  options: Omit<CreateTestDbOptions, "baseline"> = {},
): Promise<TestDb> {
  return createTestDb({ ...options, baseline: await migratedBaseline() });
}
