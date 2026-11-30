import { _deployDeployments } from "@plugins/apps/plugins/deploy/plugins/deployments/server";
import { index } from "drizzle-orm/pg-core";
import { defineEntity } from "@plugins/infra/plugins/entities/server";
import { defineExtension } from "@plugins/infra/plugins/entity-extensions/server";
import { publicPathOutagesEntityRef } from "../../core";
import { boxLinkRowShape, publicPathRowShape } from "../../shared/shape";

// A deployment's link at its last state change: an entity extension (like
// health's `deploy_servers_ext_health`) — link-written state with its own
// writer and lifecycle, cascading with the deployment.
export const deploymentBoxLink = defineExtension(
  _deployDeployments,
  "box_link",
  boxLinkRowShape,
);
// Re-exported so drizzle-kit discovers the underlying pgTable.
export const _deployDeploymentsBoxLinkExt = deploymentBoxLink.table;

// A deployment's public path at its last changed probe (the public-path
// probe's record), the same kind of link-written side-table.
export const deploymentPublicPath = defineExtension(
  _deployDeployments,
  "public_path",
  publicPathRowShape,
);
export const _deployDeploymentsPublicPathExt = deploymentPublicPath.table;

// Every ended outage of a deployment's public path (the probe's history; the
// side-table above keeps only the current record). Cascades with the
// deployment; bounded by `publicPathOutageRetention`.
const publicPathOutages = defineEntity(publicPathOutagesEntityRef, {
  primaryKey: "id",
  columns: {
    deploymentId: {
      references: { column: () => _deployDeployments.id, onDelete: "cascade" },
    },
  },
  indexes: (t) => [
    index("deploy_public_path_outages_deployment_idx").on(
      t.deploymentId,
      t.since.desc(),
    ),
    index("deploy_public_path_outages_since_idx").on(t.since),
  ],
});
export const _deployPublicPathOutages = publicPathOutages.table;
