import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { testSchemaOwner } from "@plugins/framework/plugins/server-core/core/testing";
import type { Migration, SchemaLayerInputs } from "../internal/runner";
import { applySchemaLayerFrom } from "./layer-code";

/**
 * The boot schema layer — `migrations` then the derived layer `inputs`
 * declares (rollup tables, every trigger set, views), in one committed
 * transaction — on a test database, exactly as a serving host's boot runs
 * it, with no contract deferred (no older code is connected) and nothing
 * settled in this process (`migrationsReady` is the boot's).
 */
export async function applyTestSchemaLayer(
  db: NodePgDatabase,
  migrations: Migration[],
  inputs: SchemaLayerInputs,
): Promise<void> {
  await applySchemaLayerFrom(db, migrations, inputs, {
    commit: true,
    owner: testSchemaOwner(),
    deferContract: false,
  });
}
