import { ExcludeFromFork } from "@plugins/database/plugins/admin/server";
import { ExcludeFromChangeFeed } from "@plugins/network/plugins/live/plugins/change-feed/server";
import { defineRetention } from "@plugins/infra/plugins/retention/server";
import { _httpRefusalHours, _httpRefusalKeys } from "./tables";

const NORMAL_REASON =
  "What is normal for this database's own refusals (the unusual-refusals watch); main's agent traffic is not a worktree's normal, so a fork starts empty and warms up on its own.";
const IN_PROCESS_REASON =
  "Read once at boot and written by the unusual-refusals watch, in process; no live reader.";

export const refusalTableExclusions = [
  ExcludeFromFork({ table: _httpRefusalKeys, reason: NORMAL_REASON }),
  ExcludeFromFork({ table: _httpRefusalHours, reason: NORMAL_REASON }),
  ExcludeFromChangeFeed({ table: _httpRefusalKeys, reason: IN_PROCESS_REASON }),
  ExcludeFromChangeFeed({
    table: _httpRefusalHours,
    reason: IN_PROCESS_REASON,
  }),
];

export const refusalRetentions = [
  // The baseline reads 7 days and an hour back; a day of slack.
  defineRetention({
    table: _httpRefusalHours,
    column: "hour",
    ttlDays: 8,
    perWorktree: true,
  }),
  // A key unseen for 7 days is new again either way. Kept long because the
  // oldest key's first refusal is when this database's counting began (the
  // warm-up); like the reports engine's seen set, 400 days.
  defineRetention({
    table: _httpRefusalKeys,
    column: "lastSeen",
    ttlDays: 400,
    perWorktree: true,
  }),
];
