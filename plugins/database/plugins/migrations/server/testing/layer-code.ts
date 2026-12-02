import { defineSourceSet } from "@plugins/packages/plugins/source-digest/core";
import { applySchemaLayerFrom, runMigrations } from "../internal/runner";

/**
 * The code a test database's migrated baseline is built by — the migration
 * runner and the boot schema layer, with every installer they call (trigger
 * sets, rollup tables, views) — as a source set. `migratedBaseline` folds its
 * digest into the key, so a checkout whose runner or installers differ never
 * reuses a member another checkout built. This small module includes itself:
 * its closure is the runner's.
 */
export const schemaLayerCode = defineSourceSet(
  "the migration runner and boot schema layer a test database's baseline is built by",
);
schemaLayerCode.include(import.meta);

export { applySchemaLayerFrom, runMigrations };
