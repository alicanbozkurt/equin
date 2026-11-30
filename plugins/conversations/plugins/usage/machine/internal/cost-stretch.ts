import {
  emptyUsageBuckets,
  foldUsageEntry,
  type DayBucket,
} from "@plugins/infra/plugins/claude-cli/plugins/usage-ledger/core";

// The pure half of the cost by the hour (`cost-by-hour.ts`): which lines
// of a conversation's transcripts carry usage, and the ledger's own fold
// (`foldUsageEntry`) over the ones written in a stretch of time — so the
// stretch is counted exactly as the sync counts it into the ledger: one entry
// per message, at its largest output, tiered per entry, cache writes split by
// TTL, deduped across the files of a resumed chain.

/** A transcript line that carries usage, as the fold reads it, with its instant. */
export interface UsageLine {
  /** The line's timestamp, epoch ms. */
  t: number;
  /** The fields `foldUsageEntry` reads, and nothing else (the memo holds these). */
  entry: {
    timestamp: string;
    requestId?: string;
    message: { id?: string; model?: string; usage: unknown };
  };
}

/**
 * The usage line `text` is, or null: not JSON (a torn or foreign line is the
 * transcript reader's to report), no usage, or no timestamp — a line with no
 * instant cannot be placed before or after a reading position.
 */
export function usageLineOf(text: string): UsageLine | null {
  // Most lines carry no usage: skip them before paying for the parse.
  if (!text.includes('"usage"')) return null;
  let line: unknown;
  try {
    line = JSON.parse(text);
  } catch (err) {
    if (!(err instanceof SyntaxError)) throw err;
    return null;
  }
  if (typeof line !== "object" || line === null) return null;
  const { timestamp, requestId, message } = line as Record<string, unknown>;
  if (typeof timestamp !== "string") return null;
  if (typeof message !== "object" || message === null) return null;
  const { id, model, usage } = message as Record<string, unknown>;
  if (typeof usage !== "object" || usage === null) return null;
  const t = Date.parse(timestamp);
  if (Number.isNaN(t)) return null;
  return {
    t,
    entry: {
      timestamp,
      ...(typeof requestId === "string" ? { requestId } : {}),
      message: {
        ...(typeof id === "string" ? { id } : {}),
        ...(typeof model === "string" ? { model } : {}),
        usage,
      },
    },
  };
}

/** The conversation's cost once every usage line up to `t` (epoch ms) is counted. */
export interface CostStep {
  t: number;
  costUsd: number;
}

/**
 * The ledger rows an hour's reading is anchored on: the conversation's priced
 * ledger is the truth (the stat's total at the end of the transcript is its
 * sum), so the reading never adds a transcript cost of its own — it only
 * spreads each ledger row over the transcript lines it holds.
 *
 * A row's hour is not always the hour of its lines: the history import filed
 * a conversation's pre-ledger count as day buckets at 00:00 UTC, so one row
 * holds a whole day. A row is therefore taken to hold the lines from its own
 * instant up to the next row's — exact for hourly rows (an hour with lines has
 * its own row), and a day bucket's cost spread over its day.
 */
export interface LedgerSegment {
  /** The instant (epoch ms) of the latest ledger row at or before the hour. */
  start: number;
  /** The next ledger row's instant after it (`Infinity`: none yet). */
  end: number;
  /** The ledger's cost of the rows before `start`. */
  before: number;
  /** The ledger's cost of the rows at `start` — what the segment's lines add. */
  cost: number;
}

/** What one hour's reading is: its cost at the hour's start, and every move inside it. */
export interface HourSteps {
  /** The cost at the hour's first instant (before any of its lines). */
  atStart: number;
  /** One per instant the cost moves in the hour, ascending. */
  steps: CostStep[];
  /** Each model with no price, at the first instant one of its lines is counted. */
  unpricedFrom: { model: string; t: number }[];
}

/**
 * The cost at every instant of the hour `[from, to)` (epoch ms) a usage line
 * moves it: the segment's `before` plus its ledger `cost` × the share of the
 * segment's transcript cost counted so far — so the reading meets the ledger
 * at the segment's end and never passes it (a sync still behind the
 * transcript, a day bucket, a transcript the ledger counted differently: the
 * ledger wins). The transcript cost is the ledger's own fold
 * (`foldUsageEntry`) priced by `price` (null: no price — left out, its model
 * named).
 *
 * The lines of every file are folded in time order (a stable sort, so lines of
 * one instant keep the order the sync reads the files in: the session chain,
 * oldest first, then the sub-agents) through ONE seen-set, so a resumed
 * session's copied history counts once. The lines before the segment are
 * folded first, unpriced, as the sync's seen-set has them: a message begun
 * before it and topped up inside it belongs to the earlier rows. With no
 * priced line in the segment (its transcripts gone, or only unpriced models)
 * the whole row counts from the segment's start.
 */
export function costSteps(
  files: readonly (readonly UsageLine[])[],
  segment: LedgerSegment,
  from: number,
  to: number,
  price: (bucket: DayBucket) => number | null,
): HourSteps {
  const lines = files
    .flat()
    .filter((line) => line.t < segment.end)
    .sort((a, b) => a.t - b.t);
  const fold = emptyUsageBuckets();
  let i = 0;
  for (; i < lines.length && lines[i]!.t < segment.start; i++) {
    foldUsageEntry(fold, lines[i]!.entry);
  }
  // The earlier rows' buckets: a top-up lands in them, never in the segment.
  const earlier = new Set(fold.buckets.keys());
  // The segment's transcript cost at each instant it moves.
  const points: CostStep[] = [];
  const unpricedFrom: HourSteps["unpricedFrom"] = [];
  const unpriced = new Set<string>();
  for (; i < lines.length; i++) {
    const line = lines[i]!;
    foldUsageEntry(fold, line.entry);
    // Every line of one instant is counted before the instant is priced.
    if (lines[i + 1]?.t === line.t) continue;
    let costUsd = 0;
    for (const [key, bucket] of fold.buckets) {
      if (earlier.has(key)) continue;
      const cost = price(bucket);
      if (cost !== null) costUsd += cost;
      else if (!unpriced.has(bucket.model)) {
        unpriced.add(bucket.model);
        if (line.t < to) unpricedFrom.push({ model: bucket.model, t: line.t });
      }
    }
    if (costUsd !== (points.at(-1)?.costUsd ?? 0))
      points.push({ t: line.t, costUsd });
  }
  const total = points.at(-1)?.costUsd ?? 0;
  const ledgerAt = (stretch: number): number =>
    segment.before +
    (total > 0 ? segment.cost * (stretch / total) : segment.cost);
  let atStart = ledgerAt(0);
  const steps: CostStep[] = [];
  for (const p of points) {
    if (p.t < from) atStart = ledgerAt(p.costUsd);
    else if (p.t < to) steps.push({ t: p.t, costUsd: ledgerAt(p.costUsd) });
  }
  return { atStart, steps, unpricedFrom };
}
