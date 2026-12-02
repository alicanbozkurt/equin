import { createHash } from "node:crypto";
import {
  createTestDb,
  extendBaseline,
  type CreateTestDbOptions,
  type TestDb,
  type TestDbBaseline,
  type TestDbLayer,
} from "@plugins/database/plugins/db-test-fixture/server/testing";
import {
  DERIVED_VIEW_STATE_TABLE_NAME,
  MIGRATIONS_TABLE_NAME,
} from "@plugins/database/plugins/derived-views/core";
import {
  MigrationSource,
  type SchemaLayerInputs,
} from "@plugins/database/plugins/migrations/server";
import {
  applyTestSchemaLayer,
  runMigrations,
  schemaLayerCode,
  schemaLayerStamp,
} from "@plugins/database/plugins/migrations/server/testing";
import { sourceDigest } from "@plugins/packages/plugins/source-digest/server";

/**
 * The derived objects a suite needs on top of the migrations — views, rollup
 * tables, trigger sets, derived `updated_at` triggers — as the declarations
 * their plugins contribute to the boot schema layer. Installed BY that layer
 * (`applySchemaLayer`'s code, not a test copy of it) and keyed by its stamp.
 */
export type DerivedLayer = Partial<
  Pick<
    SchemaLayerInputs,
    "views" | "derivedTables" | "updatedAtSpecs" | "triggers"
  >
>;

/** Several suites' derived needs as one layer (each list concatenated). */
export function mergeDerived(...layers: readonly DerivedLayer[]): DerivedLayer {
  return {
    views: layers.flatMap((l) => l.views ?? []),
    derivedTables: layers.flatMap((l) => l.derivedTables ?? []),
    updatedAtSpecs: layers.flatMap((l) => l.updatedAtSpecs ?? []),
    triggers: layers.flatMap((l) => l.triggers ?? []),
  };
}

const short = (text: string): string =>
  createHash("sha256").update(text).digest("hex").slice(0, 16);

/**
 * Every migration this host's `MigrationSource` lists, as a test-database
 * baseline. Under `bun test` the source is the desktop's (the preload
 * provides the desktop host's services), so this is the committed
 * `data/*.sql`.
 *
 * - No `derived`: the migrations alone, in one transaction, no derived layer.
 *   Keyed by the migrations' hashes and the runner's code.
 * - With `derived`: the boot schema layer over them, installing exactly the
 *   declarations given. Keyed by the layer's stamp (`schemaLayerStamp`, a
 *   pure digest of every migration and declaration), so a member built for
 *   another migration set or another declaration is never reused for this
 *   one, and suites declaring the same objects share members. The runner's and
 *   installers' code (`schemaLayerCode`) is in the key too.
 */
export async function migratedBaseline(
  derived?: DerivedLayer,
): Promise<TestDbBaseline> {
  const migrations = await MigrationSource.get().list();
  // The runner and installers are part of what a member holds: a checkout
  // whose code differs builds its own.
  const code = await sourceDigest([schemaLayerCode]);
  if (derived === undefined) {
    return {
      key: `migrations:${short(`${migrations.map((m) => m.hash).join(",")}\n${code}`)}`,
      build: ({ db }) => runMigrations(db, migrations),
      keptTables: [MIGRATIONS_TABLE_NAME],
    };
  }
  const inputs: SchemaLayerInputs = {
    views: derived.views ?? [],
    derivedTables: derived.derivedTables ?? [],
    updatedAtSpecs: derived.updatedAtSpecs ?? [],
    triggers: derived.triggers ?? [],
    claimedTriggerSets: [],
    stampParts: [],
  };
  return {
    key: `schema:${short(`${schemaLayerStamp(migrations, inputs)}\n${code}`)}`,
    build: ({ db }) => applyTestSchemaLayer(db, migrations, inputs),
    keptTables: [
      MIGRATIONS_TABLE_NAME,
      // rebuildDerivedViews records the view layer's signature here.
      ...(inputs.views.length > 0 ? [DERIVED_VIEW_STATE_TABLE_NAME] : []),
    ],
  };
}

export interface MigratedTestDbOptions extends Omit<
  CreateTestDbOptions,
  "baseline"
> {
  /** Derived objects the suite reads or writes through (see `DerivedLayer`). */
  derived?: DerivedLayer;
  /** Further DDL the suite needs (a queue schema, …), built after `derived`, in order. */
  layers?: readonly TestDbLayer[];
}

/**
 * `createTestDb` holding the full real schema, exactly what production's
 * migrations create — plus the derived layer and the layers the suite
 * declares. The only way to migrate a test database: a pooled one that
 * already holds this baseline is reused with its rows cleared.
 */
export async function createMigratedTestDb(
  options: MigratedTestDbOptions = {},
): Promise<TestDb> {
  const { derived, layers = [], ...rest } = options;
  let baseline = await migratedBaseline(derived);
  for (const layer of layers) baseline = await extendBaseline(baseline, layer);
  return createTestDb({ ...rest, baseline });
}
