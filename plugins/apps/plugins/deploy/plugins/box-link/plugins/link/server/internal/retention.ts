import { defineRetention } from "@plugins/infra/plugins/retention/server";
import { _deployPublicPathOutages } from "./tables";

// The public path's outage history, one row per outage (a handful a week):
// a year answers "how often, how long, since when" across seasons of the
// Cloudflare ↔ origin path. Main-only (the default): only main's probe writes
// it; a worktree's fork holds a copy swept with its fork.
export const publicPathOutageRetention = defineRetention({
  table: _deployPublicPathOutages,
  column: "since",
  ttlDays: 365,
});
