// The migrations alone, no derived layer, in one transaction: the baseline of a
// test database (`db-test-fixture/migrated`'s `createMigratedTestDb`). Boot runs
// `applySchemaLayer`.
export { runMigrations } from "../internal/runner";
