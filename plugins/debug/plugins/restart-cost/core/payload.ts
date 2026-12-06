import { z } from "zod";
import { FINDING_SOURCES } from "@plugins/debug/plugins/slow-ops/core";

/** How many ops a day's ranking of work files, the largest first. */
export const RESTART_COST_TOP_N = 10;
/**
 * How many queue gates a day's ranking files beside the work: a gate's
 * readers' waits sum (in parallel, often to more than the wall clock), so
 * they are ranked apart, never against work — one congested gate would
 * otherwise top every day and hide the work that held it.
 */
export const RESTART_COST_TOP_QUEUED = 3;
/**
 * An op held for less than this over a whole day files nothing: a few
 * seconds a day is not worth a person's look, whatever its rank.
 */
export const RESTART_COST_MIN_DAY_MS = 10_000;

/** What an op's held own time was made of, summed over its findings that carried a split. */
export const RestartCostSplitSchema = z.object({
  /** The own time the split covers (findings without one — a tab's item, a count — are outside it). */
  coveredMs: z.number(),
  cpuMs: z.number(),
  stalledMs: z.number(),
  dbMs: z.number(),
  ioMs: z.number(),
  otherAwaitedMs: z.number(),
});
export type RestartCostSplit = z.infer<typeof RestartCostSplitSchema>;

/** One op of a day's ranking, as the report on another op lists it. */
export const RestartCostEntrySchema = z.object({
  rank: z.number(),
  source: z.enum(FINDING_SOURCES),
  op: z.string(),
  totalMs: z.number(),
  restarts: z.number(),
});
export type RestartCostEntry = z.infer<typeof RestartCostEntrySchema>;

/**
 * The `restart-cost` report: one op's work held as evidence across one UTC
 * day's restarts of this backend (D29). One report per op (fingerprint
 * `restart-cost:<source>:<op>`), so its fix is judged on its own; a day's
 * ranking files as one incident (one bell), each report listing the others.
 */
export const RestartCostPayloadSchema = z.object({
  /** The UTC day, `YYYY-MM-DD`: restarts whose backend became ready in it. */
  day: z.string(),
  source: z.enum(FINDING_SOURCES),
  /** The op, as its monitor names it (`loader prototypes.list`, `wait read-admit`, an op-rate `<kind> <label>`, a boot hook's span). */
  op: z.string(),
  /**
   * Which ranking it is in: `work` (own time the op spent) or `queued` (a
   * gate's queue — readers' waits summed, ranked apart from work).
   */
  measure: z.enum(["work", "queued"]),
  /** Its place in its ranking, 1 the largest. */
  rank: z.number(),
  /** Own time held, summed over the day (ms). */
  totalMs: z.number(),
  /** Findings held. */
  count: z.number(),
  /** Restarts it was held in. */
  restarts: z.number(),
  /** The day's restarts whose tabs replayed (any held finding is in one of them). */
  dayRestarts: z.number(),
  /** totalMs ÷ restarts: what one restart it ran in paid. */
  perRestartMs: z.number(),
  /** The largest one finding (ms). */
  maxMs: z.number(),
  /** An op-rate burst: calls counted, summed. */
  calls: z.number().optional(),
  split: RestartCostSplitSchema.optional(),
  /** The newest finding's own message, as its report would have said it. */
  sample: z.string(),
  /** Every op of its ranking held that day, summed (ms), and how many distinct ops. */
  dayTotalMs: z.number(),
  dayOps: z.number(),
  /** The rest of the same ranking that day. */
  others: z.array(RestartCostEntrySchema).max(RESTART_COST_TOP_N),
});
export type RestartCostPayload = z.infer<typeof RestartCostPayloadSchema>;
