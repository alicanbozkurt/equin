import {
  boolean,
  doublePrecision,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
} from "drizzle-orm/pg-core";
import { z } from "zod";
import { parsedText } from "@plugins/database/plugins/sql-column/server";
import { FINDING_SOURCES } from "@plugins/debug/plugins/slow-ops/core";

// Plain `pgTable`s, not `defineEntity`: counters, not domain records. Written by
// this backend as its restart's findings are held, read once a day by the
// ranking job (./daily-job.ts).

/**
 * One row per backend that became ready (a restart): when, on what code, and
 * whether any tab replayed onto it — only such a restart can hold findings.
 */
export const _restartCostRestarts = pgTable(
  "restart_cost_restarts",
  {
    /** This backend process (minted at module load). */
    boot: text("boot").primaryKey(),
    readyAt: timestamp("ready_at", { withTimezone: true }).notNull(),
    /** The commit this backend runs (server-build-id's pin), null when it cannot name one. */
    commit: text("commit"),
    replayed: boolean("replayed").notNull(),
  },
  (t) => [index("restart_cost_restarts_ready_idx").on(t.readyAt)],
);

/**
 * One row per (restart, op): the findings held as evidence in that restart's
 * recovery, summed. Bounded by restarts × the ops each holds, never by how
 * many findings one op made (a gate's 2,000 waits in one restart is one row).
 */
export const _restartCostOps = pgTable(
  "restart_cost_ops",
  {
    boot: text("boot").notNull(),
    source: parsedText("source", z.enum(FINDING_SOURCES)).notNull(),
    op: text("op").notNull(),
    count: integer("count").notNull(),
    totalMs: doublePrecision("total_ms").notNull(),
    maxMs: doublePrecision("max_ms").notNull(),
    /** An op-rate burst's calls; 0 for anything else. */
    calls: integer("calls").notNull(),
    /** Own time of the findings that carried a split, and its parts. */
    splitMs: doublePrecision("split_ms").notNull(),
    cpuMs: doublePrecision("cpu_ms").notNull(),
    stalledMs: doublePrecision("stalled_ms").notNull(),
    dbMs: doublePrecision("db_ms").notNull(),
    ioMs: doublePrecision("io_ms").notNull(),
    otherAwaitedMs: doublePrecision("other_awaited_ms").notNull(),
    /** A gate's queue: readers' summed waits, ranked apart from work. */
    queued: boolean("queued").notNull(),
    /** The newest finding's message. */
    sample: text("sample").notNull(),
    /** When a finding last landed in this row: retention's clock. */
    lastAt: timestamp("last_at", { withTimezone: true }).notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.boot, t.source, t.op] }),
    index("restart_cost_ops_last_idx").on(t.lastAt),
  ],
);

/**
 * The UTC days whose ranking was filed — written before filing, so a day is
 * filed at most once, and a day the job missed (main down at its hour) is
 * filed by the next run.
 */
export const _restartCostDaysFiled = pgTable("restart_cost_days_filed", {
  /** `YYYY-MM-DD`. */
  day: text("day").primaryKey(),
  filedAt: timestamp("filed_at", { withTimezone: true }).notNull(),
});
