import type { ServerPluginDefinition } from "@plugins/framework/plugins/server-core/core";
import { ReportKind } from "@plugins/reports/server";
import { RailCellFaultPayloadSchema, railCellFaultFingerprint } from "../core";
import {
  renderRailCellFaultTask,
  RAIL_CELL_FAULT_NOTIF_COOLDOWN_MS,
} from "./internal/rail-cell-fault-task";

export default {
  description:
    "Rail-cell-fault report kind: validates ui-kit's icon-rail fault payloads (a rail cell off the rail's axis, or text written straight into a box holding a cell), fingerprints by cause + the element's source line, and renders a task naming it. Re-arms every 6h.",
  contributions: [
    ReportKind({
      kind: "rail-cell-fault",
      schema: RailCellFaultPayloadSchema,
      fingerprint: railCellFaultFingerprint,
      meta: {
        tag: "[rail-cell-fault]",
        notif: "A sidebar's icon rail drew a glyph off its axis",
        // `warning`: the rail stays usable; it looks wrong.
        variant: "warning",
        category: "error",
        notifCooldownMs: RAIL_CELL_FAULT_NOTIF_COOLDOWN_MS,
      },
      renderTask: renderRailCellFaultTask,
    }),
  ],
} satisfies ServerPluginDefinition;
