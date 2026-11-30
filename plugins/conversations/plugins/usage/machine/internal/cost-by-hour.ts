import { z } from "zod";
import { sql } from "drizzle-orm";
import { db } from "@plugins/database/server";
import { executeRows } from "@plugins/database/plugins/sql-rows/core";
import { serveValue } from "@plugins/network/plugins/live/machine";
import { stat } from "@plugins/packages/plugins/timed-fs/core";
import { createKeyedMutex } from "@plugins/packages/plugins/keyed-mutex/core";
import { resolveTranscriptPathsOf } from "@plugins/conversations/plugins/transcript-watcher/server";
import {
  followedTranscriptChain,
  transcriptChainFollows,
} from "@plugins/conversations/plugins/transcript-source/server";
import {
  listSubagentEntries,
  subagentDirOf,
} from "@plugins/conversations/plugins/conversation-view/plugins/jsonl-viewer/plugins/subagents/machine";
import { conversationSpendSource } from "@plugins/infra/plugins/claude-cli/plugins/usage-ledger/core";
import {
  _claudeModelRates,
  _claudePriceVersions,
  claudeSpendHoursView,
  priceWithRates,
  ratesInForceAt,
} from "@plugins/infra/plugins/claude-cli/plugins/usage-ledger/plugins/pricing/server";
import { conversationCostByHour } from "../../core";
import { conversationUsageByIdServed } from "../../server/internal/served";
import {
  costSteps,
  usageLineOf,
  type LedgerSegment,
  type UsageLine,
} from "./cost-stretch";

// ─── What this is ──────────────────────────────────────────────────────────────
//
// What a conversation had cost through one UTC hour (`conversationCostByHour`):
// the transcript's cost stat reads the hour its reading position is in, and
// prices the position from it on the client (`costAtInstant`) — so scrolling
// within an hour reads one key, and a new key is read only when the position
// crosses an hour (it once keyed by the position itself, minting a key per row
// scrolled past, each re-run on every ledger write).
//
//   cost(t) = the priced ledger's rows before the segment
//           + the segment's rows × the share of the segment's transcript
//             cost counted by t (the ledger's fold, priced with the rates
//             in force at the segment's start) — one step per instant a
//             usage line moves it
//
// The segment is the ledger row at or before the hour, holding the lines up to
// the next row (`LedgerSegment`): an hour for a live count, a whole day for the
// history import's 00:00 day buckets. The transcript only says WHERE inside a
// row its cost lands, never how much — so the reading is the ledger's at every
// row boundary and never passes the stat's total (on 2026-11-30 a conversation
// with imported day buckets read $21 scrolled back and $18 at the end: the
// day's bucket was counted in "before" and its lines again in the stretch).
// Sub-agents' lines carry their own timestamps: their spend lands where it
// happened.
//
// Freshness: the value follows the conversation's usage row, which the
// database moves on every ledger write for this conversation (and on a price
// correction) — the sync writes after reading each append, so a line written
// in the hour reaches the value through it; and the transcript chain, which
// decides the files.

/** Each file's usage lines, read incrementally (an append costs its bytes). */
interface FileLines {
  /** Byte offset of the first line not read — always a line start. */
  offset: number;
  lines: UsageLine[];
}

/**
 * Per conversation, its files' usage lines — held for the conversations being
 * read, least recently read first, bounded: a reader scrolling one transcript
 * asks for the hours it crosses, and every ledger write re-folds the hours
 * being read, each a fold over memory.
 */
const held = new Map<string, Map<string, FileLines>>();
const HELD_MAX = 16;
const reads = createKeyedMutex("usage.cost-by-hour");

function filesOf(conversationId: string): Map<string, FileLines> {
  const files = held.get(conversationId) ?? new Map<string, FileLines>();
  held.delete(conversationId);
  held.set(conversationId, files);
  for (const oldest of held.keys()) {
    if (held.size <= HELD_MAX) break;
    held.delete(oldest);
  }
  return files;
}

const NEWLINE = 0x0a;
/** One read's bytes: a first read of a 100 MB transcript holds a chunk, not the file. */
const READ_CHUNK = 8 * 1024 * 1024;
const decoder = new TextDecoder();

async function sizeOf(path: string): Promise<number | null> {
  try {
    return (await stat(path)).size;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
    return null;
  }
}

/** `prev` brought up to the complete lines `path` holds now (from 0 when it shrank). */
async function readLines(
  path: string,
  prev: FileLines | undefined,
): Promise<FileLines> {
  const size = await sizeOf(path);
  // Gone: what was read stays — the ledger keeps a vanished file's tokens too.
  if (size === null) return prev ?? { offset: 0, lines: [] };
  const from = prev && prev.offset <= size ? prev : { offset: 0, lines: [] };
  if (from.offset === size) return from;
  const lines = [...from.lines];
  const file = Bun.file(path);
  let offset = from.offset;
  let carry: Uint8Array = new Uint8Array(0);
  for (let at = from.offset; at < size;) {
    const to = Math.min(size, at + READ_CHUNK);
    const read = await file.slice(at, to).bytes();
    at = to;
    const bytes = carry.length === 0 ? read : concat(carry, read);
    const end = bytes.lastIndexOf(NEWLINE);
    if (end < 0) {
      carry = bytes;
      continue;
    }
    for (const text of decoder.decode(bytes.subarray(0, end)).split("\n")) {
      const line = usageLineOf(text);
      if (line) lines.push(line);
    }
    offset += end + 1;
    carry = bytes.subarray(end + 1);
  }
  return { offset, lines };
}

function concat(a: Uint8Array, b: Uint8Array): Uint8Array {
  const out = new Uint8Array(a.length + b.length);
  out.set(a);
  out.set(b, a.length);
  return out;
}

/** The usage lines of `paths`, in order, each file brought up to date. */
async function usageLinesOf(
  conversationId: string,
  paths: readonly string[],
): Promise<UsageLine[][]> {
  return reads.run(conversationId, async () => {
    const files = filesOf(conversationId);
    const out: UsageLine[][] = [];
    for (const path of paths) {
      const next = await readLines(path, files.get(path));
      files.set(path, next);
      out.push(next.lines);
    }
    return out;
  });
}

const LedgerSegmentSchema = z.object({
  start: z.number().nullable(),
  end: z.number().nullable(),
  before: z.number(),
  cost: z.number(),
  unpriced: z.array(z.string()),
});

/**
 * The ledger rows `hour`'s reading is anchored on (`LedgerSegment`), and the
 * models left unpriced before it — or null: the conversation has no ledger
 * row at or before the hour (not counted yet), so it had cost nothing.
 */
async function ledgerSegment(
  conversationId: string,
  hour: Date,
): Promise<(LedgerSegment & { unpriced: string[] }) | null> {
  const v = claudeSpendHoursView;
  const source = conversationSpendSource(conversationId);
  const h = hour.toISOString();
  const [row] = await executeRows(db, {
    label: "conversation ledger segment",
    query: sql`
      WITH a AS (
        SELECT max(${v.hour}) AS start FROM ${v}
         WHERE ${v.source} = ${source} AND ${v.hour} <= ${h}::timestamptz
      )
      SELECT (extract(epoch FROM a.start) * 1000)::float8 AS start,
             (SELECT extract(epoch FROM min(${v.hour})) * 1000 FROM ${v}
               WHERE ${v.source} = ${source} AND ${v.hour} > ${h}::timestamptz
             )::float8 AS "end",
             coalesce(sum(${v.costUsd}) FILTER (WHERE ${v.hour} < a.start), 0)::float8 AS before,
             coalesce(sum(${v.costUsd}) FILTER (WHERE ${v.hour} = a.start), 0)::float8 AS cost,
             coalesce(array_agg(DISTINCT ${v.model})
                        FILTER (WHERE ${v.costUsd} IS NULL AND ${v.hour} < a.start), '{}') AS unpriced
        FROM a
        LEFT JOIN ${v} ON ${v.source} = ${source} AND ${v.hour} <= a.start
       GROUP BY a.start`,
    row: LedgerSegmentSchema,
  });
  if (!row) throw new Error("an aggregate answered no row");
  if (row.start === null) return null;
  return {
    start: row.start,
    end: row.end ?? Infinity,
    before: row.before,
    cost: row.cost,
    unpriced: row.unpriced,
  };
}

const HOUR_MS = 3_600_000;

export const conversationCostByHourServed = serveValue(conversationCostByHour, {
  source: "external",
  changes: "notified",
  follows: (follow) => ({
    ...transcriptChainFollows(follow),
    // Moved by the database on every ledger write for this conversation and
    // on a price correction (`cost-triggers.ts`).
    usage: follow(conversationUsageByIdServed, ({ id }) => ({ ids: [id] })),
  }),
  reads: {
    tables: [],
    reason:
      "nothing read whole: the ledger and the rates reach it through the usage row it follows",
    notified: {
      relations: [
        claudeSpendHoursView,
        _claudeModelRates,
        _claudePriceVersions,
      ],
      reason:
        "the conversation's priced ledger hours and the rates in force: each write that moves them moves the conversation's usage row, which the value follows",
    },
  },
  loader: async ({ id, hour: hourIso }, { followed }) => {
    const hour = new Date(hourIso);
    const segment = await ledgerSegment(id, hour);
    // Nothing counted at or before the hour: it had cost nothing yet.
    if (segment === null)
      return {
        before: { costUsd: 0, unpricedModels: [] },
        steps: [],
        unpricedFrom: [],
      };
    const sessionPaths = await resolveTranscriptPathsOf(
      followedTranscriptChain(followed),
    );
    const agents = await listSubagentEntries(sessionPaths.map(subagentDirOf));
    const [files, rates] = await Promise.all([
      usageLinesOf(id, [
        ...sessionPaths,
        ...agents.map((a) => a.transcriptPath),
      ]),
      ratesInForceAt(db, new Date(segment.start)),
    ]);
    const { atStart, steps, unpricedFrom } = costSteps(
      files,
      segment,
      hour.getTime(),
      hour.getTime() + HOUR_MS,
      (bucket) => priceWithRates(rates, bucket),
    );
    return {
      before: {
        costUsd: atStart,
        unpricedModels: [...segment.unpriced].sort(),
      },
      steps,
      unpricedFrom,
    };
  },
});
