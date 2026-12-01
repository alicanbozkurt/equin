import {
  MODULE_EVAL_ID,
  type BootSpan,
} from "@plugins/primitives/plugins/perfs/plugins/boot-trace/core";

/** The parts of a Resource Timing entry {@link bootWaitsAt} reads. */
export interface FileTiming {
  startTime: number;
  responseEnd: number;
  /** 0 for a cached file (and another origin's without Timing-Allow-Origin). */
  transferSize: number;
}

const seconds = (ms: number): string => `${(ms / 1000).toFixed(1)} s`;

/**
 * What a page load was waiting for at `atMs` (its ready budget) when the
 * budget ran out before the page's own code ran: its boot. The reads the page
 * asks for once it runs cannot have held it, so naming them would point at
 * the wrong thing (report-1796083685-zjz8y7: two reads asked 24 ms before the
 * report, answered 37 ms later, named as what a 9.4 s load waited for).
 *
 * - The page's code, when the entry module evaluated after `atMs` (or not
 *   yet): the files that started before it, their bytes over the wire, when the
 *   last of them ended.
 * - Every boot step (a span other than a boot-snapshot entry) open at `atMs`:
 *   its label, start and end.
 *
 * `nowMs` stands for a step or a code load not ended yet. PURE.
 */
export function bootWaitsAt(
  spans: readonly BootSpan[],
  files: readonly FileTiming[],
  atMs: number,
  nowMs: number,
): string[] {
  const out: string[] = [];
  const codeRanMs = spans.find((s) => s.id === MODULE_EVAL_ID)?.startMs;
  if (codeRanMs === undefined || codeRanMs > atMs) {
    const until = codeRanMs ?? nowMs;
    const before = files.filter((f) => f.startTime < until);
    const bytes = before.reduce((sum, f) => sum + (f.transferSize || 0), 0);
    const lastEnd = before.reduce(
      (last, f) => Math.max(last, Math.min(f.responseEnd, until)),
      0,
    );
    out.push(
      `boot: page code — ${before.length} files, ${Math.round(bytes / 1024)} KB over the wire, last ended at ${seconds(lastEnd)}; ` +
        (codeRanMs === undefined
          ? "code not run yet"
          : `code ran at ${seconds(codeRanMs)}`),
    );
  }
  for (const s of spans) {
    if (s.phase === "resources" || s.durationMs <= 0) continue;
    const end = s.startMs + s.durationMs;
    if (s.startMs <= atMs && end > atMs)
      out.push(
        `boot: ${s.label} — ${seconds(s.startMs)} → ${seconds(Math.min(end, nowMs))}`,
      );
  }
  return out;
}
