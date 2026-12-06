import type { ServerPluginDefinition } from "@plugins/framework/plugins/server-core/core";
import { restartCostDailyJob } from "./internal/daily-job";
import { recordHeldFindings, recordRestart } from "./internal/recorder";
import { restartCostKind } from "./internal/restart-cost-kind";
import {
  daysFiledRetention,
  opsRetention,
  restartsRetention,
  tableContributions,
} from "./internal/table-contributions";

export default {
  description:
    "Restart cost (D29): every server per-op finding held as evidence of a restart's replay (slow-ops' onHeldFinding) is summed per restart and op in this backend's database, and a daily job (main) files each finished UTC day's top ops by held own time — work and queue gates ranked apart — as `restart-cost` reports, one per op, one incident, naming each op's total, per-restart cost and own-time split.",
  register: [
    restartCostDailyJob,
    restartsRetention,
    opsRetention,
    daysFiledRetention,
  ],
  contributions: [restartCostKind, ...tableContributions],
  onReadyBlocking: () => {
    recordHeldFindings();
  },
  onReady: () => {
    recordRestart();
  },
} satisfies ServerPluginDefinition;
