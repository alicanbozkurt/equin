import type { HeldFinding } from "@plugins/debug/plugins/slow-ops/server";
import type { FindingSource } from "@plugins/debug/plugins/slow-ops/core";

/** The longest op name stored: a db op is its SQL. */
export const MAX_OP_CHARS = 300;
const MAX_SAMPLE_CHARS = 500;

/** One (source, op)'s held findings of this restart, summed — a row's delta. */
export interface OpDelta {
  source: FindingSource;
  op: string;
  count: number;
  totalMs: number;
  maxMs: number;
  calls: number;
  splitMs: number;
  cpuMs: number;
  stalledMs: number;
  dbMs: number;
  ioMs: number;
  otherAwaitedMs: number;
  /** A gate's queue: readers' summed waits, not work (`Finding.queued`). */
  queued: boolean;
  sample: string;
}

/**
 * Whether a held finding is a restart's cost: a server finding held in this
 * backend's restart replay. A tab's item held in its wait is the latency that
 * tab saw — once per open tab, of work a server finding already counts (or of
 * a page load, or a plain network drop) — never summed here.
 */
export function isRestartCost(h: HeldFinding): boolean {
  return h.via === "restart";
}

/** Fold held findings into one delta per (source, op), in arrival order. */
export function foldHeld(held: readonly HeldFinding[]): OpDelta[] {
  const byKey = new Map<string, OpDelta>();
  for (const { finding: f } of held) {
    const op = f.key.slice(0, MAX_OP_CHARS);
    const k = `${f.source}\u0000${op}`;
    let d = byKey.get(k);
    if (d === undefined) {
      d = {
        source: f.source,
        op,
        count: 0,
        totalMs: 0,
        maxMs: 0,
        calls: 0,
        splitMs: 0,
        cpuMs: 0,
        stalledMs: 0,
        dbMs: 0,
        ioMs: 0,
        otherAwaitedMs: 0,
        queued: false,
        sample: "",
      };
      byKey.set(k, d);
    }
    // A count's cost is its calls' own time; a timed finding's, its own.
    const ms = f.ms ?? f.calls?.ownMs ?? 0;
    d.count += 1;
    d.totalMs += ms;
    d.maxMs = Math.max(d.maxMs, ms);
    d.calls += f.calls?.count ?? 0;
    if (f.queued === true) d.queued = true;
    d.sample = f.what.slice(0, MAX_SAMPLE_CHARS);
    const s = f.ownSplit;
    if (s !== undefined) {
      d.splitMs += ms;
      d.cpuMs += s.cpuMs;
      d.stalledMs += s.stalledMs;
      for (const [what, v] of Object.entries(s.awaitedMs)) {
        if (what === "db") d.dbMs += v;
        else if (what === "io") d.ioMs += v;
        else d.otherAwaitedMs += v;
      }
    }
  }
  return [...byKey.values()];
}
