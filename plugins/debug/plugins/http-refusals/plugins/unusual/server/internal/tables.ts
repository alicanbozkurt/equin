import {
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
} from "drizzle-orm/pg-core";

// The unusual-refusals watch's memory (./watch.ts): what "normal" is for each
// refusal key. Per database: every worktree's backend counts its own refusals,
// and a fork starts empty (its own warm-up) — main's agent traffic is not a
// worktree's normal.

/** Every refusal key this database has counted, with its episode. */
export const _httpRefusalKeys = pgTable("http_refusal_keys", {
  key: text("key").primaryKey(),
  route: text("route").notNull(),
  status: integer("status").notNull(),
  kind: text("kind"),
  firstSeen: timestamp("first_seen", { withTimezone: true }).notNull(),
  lastSeen: timestamp("last_seen", { withTimezone: true }).notNull(),
  episodeUntil: timestamp("episode_until", { withTimezone: true }),
});

/** Refusals per key and UTC hour, over the lookback. */
export const _httpRefusalHours = pgTable(
  "http_refusal_hours",
  {
    key: text("key").notNull(),
    hour: timestamp("hour", { withTimezone: true }).notNull(),
    count: integer("count").notNull(),
  },
  (t) => [primaryKey({ columns: [t.key, t.hour] })],
);
