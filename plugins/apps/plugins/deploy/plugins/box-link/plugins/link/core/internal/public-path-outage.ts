import { z } from "zod";
import {
  fieldsToZodObject,
  nullable,
  type FieldsRecord,
} from "@plugins/fields/core";
import { dateField } from "@plugins/fields/plugins/date/plugins/config/core";
import { intField } from "@plugins/fields/plugins/int/plugins/config/core";
import { jsonField } from "@plugins/fields/plugins/json/plugins/config/core";
import { textField } from "@plugins/fields/plugins/text/plugins/config/core";
import { entityRef } from "@plugins/infra/plugins/entities/core";
import { externalIdField } from "@plugins/ids/core";
import { cappedList } from "@plugins/packages/plugins/list-bound/core";
import { PUBLIC_PATH_TALLY_MAX, PublicPathMissKindSchema } from "./public-path";

/**
 * One outage of a site's public path, once it ended: from its first miss
 * (`since`) through its last (`lastMissAt`) to the first ok probe after it
 * (`endedAt`) — every one, a single-minute blip below the report threshold
 * included. The probe's live record keeps only the current state (an ok
 * overwrites the failing one), so this is the history: how often the path
 * breaks and for how long. Written once, by the probe, when a failing record
 * turns ok — or when a gap in the probing (main stopped, this computer slept)
 * ends it unseen, `endedAt` null; keyed
 * `<deploymentId>@<since>` so a write retried after a failed probe step is
 * the same row.
 */
export const publicPathOutageFields = {
  id: externalIdField({
    reason:
      "derived, not minted: `<deploymentId>@<since ms>`, one outage of one deployment",
  }),
  deploymentId: textField({ label: "Deployment" }),
  since: dateField({ label: "First miss" }),
  lastMissAt: dateField({ label: "Last miss" }),
  /** Null: no probe saw it end — a gap in the probing ended it first. */
  endedAt: nullable(dateField({ label: "First ok probe" })),
  /** Misses that said something about the site (toward the down threshold). */
  misses: intField({ label: "Counted misses" }),
  /** Every failed probe of the outage, counted or not. */
  probes: intField({ label: "Failed probes" }),
  kinds: jsonField({
    schema: cappedList(PublicPathMissKindSchema, {
      max: PUBLIC_PATH_TALLY_MAX,
    }),
  }),
  linkStates: jsonField({
    schema: cappedList(z.string(), { max: PUBLIC_PATH_TALLY_MAX }),
  }),
} satisfies FieldsRecord;

export const publicPathOutagesEntityRef = entityRef(
  "deploy_public_path_outages",
  publicPathOutageFields,
);
export const PublicPathOutageSchema = fieldsToZodObject(publicPathOutageFields);
export type PublicPathOutage = z.infer<typeof PublicPathOutageSchema>;

/** An outage's key: `<deploymentId>@<since ms>`. */
export function publicPathOutageKey(deploymentId: string, since: number) {
  return `${deploymentId}@${String(since)}`;
}
