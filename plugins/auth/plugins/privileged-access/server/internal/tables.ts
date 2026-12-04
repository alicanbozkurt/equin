import { index } from "drizzle-orm/pg-core";
import {
  defineEntity,
  defaultNow,
} from "@plugins/infra/plugins/entities/server";
import { mainWriteWatchEntityRef } from "../../core";

// Main's write-gate watch list (phase 1 of
// research/2026-11-27-global-main-write-gate-privileged-access.md): one row
// per (method, route, caller, user agent), keyed by `watchKey` of those four,
// so the recorder upserts one row with one conflict target. Bounded by what
// keys it: the routes main serves × two callers × the user agents that call
// them (each cut to USER_AGENT_MAX).
const mainWriteWatch = defineEntity(mainWriteWatchEntityRef, {
  primaryKey: "key",
  columns: {
    count: { default: 0 },
    firstSeenAt: { default: defaultNow() },
    lastSeenAt: { default: defaultNow() },
  },
  indexes: (t) => [
    // The list's default order and its keyset pages.
    index("main_write_watch_last_seen_at_idx").on(t.lastSeenAt.desc(), t.key),
  ],
});

// drizzle-kit schema-glob discovery.
export const _mainWriteWatch = mainWriteWatch.table;
