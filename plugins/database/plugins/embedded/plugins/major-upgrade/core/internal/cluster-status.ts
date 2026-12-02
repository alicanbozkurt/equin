import { z } from "zod";
import { liveValue } from "@plugins/network/plugins/live/core";
import {
  FailureMarkSchema,
  UpgradeBlockedSchema,
  UpgradeStatusSchema,
} from "./records";

/**
 * The embedded cluster's major and where its last upgrade stands, as the
 * health report's Database cluster row reads it: the cluster's major (its
 * pointer's `PG_VERSION`; `null` with no cluster yet), the major this
 * backend's code declares, and the three upgrade records under `postgres/`
 * (`upgrade-status.json`, `upgrade-failed.json`, `upgrade-blocked.json`) as
 * they are on disk. Pushed: the files are watched while a tab reads it.
 */
export const ClusterStatusSchema = z.object({
  clusterMajor: z.number().int().nullable(),
  declaredMajor: z.number().int(),
  status: UpgradeStatusSchema.nullable(),
  failure: FailureMarkSchema.nullable(),
  blocked: UpgradeBlockedSchema.nullable(),
});
export type ClusterStatus = z.infer<typeof ClusterStatusSchema>;

export const clusterStatus = liveValue("major-upgrade.cluster-status", {
  schema: ClusterStatusSchema,
  needsMachine: { feature: "Reading the database cluster" },
});
