import { graphileWorkerVersion } from "../../server/internal/queue-schema";
import { SchemaStampPart } from "@plugins/database/plugins/migrations/server";

/**
 * The queue schema's part of the schema-layer stamp. An exec child enqueues
 * through the library's SQL (`add_job`, `complete_jobs`, `reschedule_jobs`)
 * but never installs the schema. So a child of code on another graphile
 * version waits until the serving backend has installed that version's queue
 * schema (`install`, its `onReadyBlocking`). Otherwise the deploy window
 * would run the new library against the old schema. See layer-stamp.ts,
 * "Boot DDL outside the layer".
 */
export const queueStampPart = SchemaStampPart({
  id: "jobs.graphile-worker",
  digest: graphileWorkerVersion(),
});
