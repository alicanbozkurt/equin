import type { TestDbLayer } from "@plugins/database/plugins/db-test-fixture/server/testing";
import { defineSourceSet } from "@plugins/packages/plugins/source-digest/core";
import {
  graphileWorkerVersion,
  installQueueSchema,
} from "../internal/queue-schema";

// The install's code: this module's closure is `installQueueSchema`'s (the
// superseded trigger set included).
const queueSchemaCode = defineSourceSet(
  "the job queue's schema install a test database's layer is built by",
);
queueSchemaCode.include(import.meta);

/**
 * The job queue's schema as a test-database layer: graphile-worker's
 * migrations plus this plugin's superseded-row trigger, installed by
 * `installQueueSchema` itself. Keyed by what decides the install: the
 * library's version (its migrations) and the install's own code (the
 * trigger set's definition with it).
 *
 * `createMigratedTestDb({ layers: [queueSchemaLayer] })`: a member that
 * holds it is reused with only its rows cleared, where installing the
 * schema inside the suite changed the member's schema and made its next
 * lease replay every migration.
 */
export const queueSchemaLayer: TestDbLayer = {
  id: "jobs.queue-schema",
  digest: graphileWorkerVersion(),
  code: queueSchemaCode,
  build: ({ connectionString }) => installQueueSchema(connectionString),
  // graphile's own ledger of the migrations it ran: emptied, the next
  // install would run them again over the existing schema.
  keptTables: ["graphile_worker.migrations"],
};
