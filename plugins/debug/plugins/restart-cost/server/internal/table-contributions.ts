import { ExcludeFromChangeFeed } from "@plugins/network/plugins/live/plugins/change-feed/server";
import {
  ExcludeFromBackup,
  ExcludeFromFork,
} from "@plugins/database/plugins/admin/server";
import { defineRetention } from "@plugins/infra/plugins/retention/server";
import {
  _restartCostDaysFiled,
  _restartCostOps,
  _restartCostRestarts,
} from "./tables";

// What one backend's restarts held, in its own database:
//  - no change feed: written during restarts, read once a day by the ranking;
//  - no fork: a worktree's restarts are its own, not main's;
//  - no backup: two weeks of observability, not user data.

const feedReason =
  "Written by this backend while its restart's findings are held and read only by the daily ranking job; nothing live reads it.";
const forkReason =
  "Restart costs of the backend that wrote them; a fork's restarts are its own.";
const backupReason =
  "Two weeks of restart-cost observability, swept daily; not user data.";

export const tableContributions = [
  ExcludeFromChangeFeed({ table: _restartCostRestarts, reason: feedReason }),
  ExcludeFromChangeFeed({ table: _restartCostOps, reason: feedReason }),
  ExcludeFromChangeFeed({ table: _restartCostDaysFiled, reason: feedReason }),
  ExcludeFromFork({ table: _restartCostRestarts, reason: forkReason }),
  ExcludeFromFork({ table: _restartCostOps, reason: forkReason }),
  ExcludeFromFork({ table: _restartCostDaysFiled, reason: forkReason }),
  ExcludeFromBackup({ table: _restartCostRestarts, reason: backupReason }),
  ExcludeFromBackup({ table: _restartCostOps, reason: backupReason }),
  ExcludeFromBackup({ table: _restartCostDaysFiled, reason: backupReason }),
];

/** Long enough to re-run a past day's ranking by hand (the job's `day`). */
const TTL_DAYS = 14;

export const restartsRetention = defineRetention({
  table: _restartCostRestarts,
  column: "readyAt",
  ttlDays: TTL_DAYS,
  perWorktree: true,
});
export const opsRetention = defineRetention({
  table: _restartCostOps,
  column: "lastAt",
  ttlDays: TTL_DAYS,
  perWorktree: true,
});
export const daysFiledRetention = defineRetention({
  table: _restartCostDaysFiled,
  column: "filedAt",
  ttlDays: TTL_DAYS,
  perWorktree: true,
});
