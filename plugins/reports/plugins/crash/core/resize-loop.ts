import { z } from "zod";
import { cappedList } from "@plugins/packages/plugins/list-bound/core";

// What a "ResizeObserver loop completed with undelivered notifications" crash
// carries instead of the stack the browser never gives it: the observer
// callbacks of the rendering step that raised it, the observations that step
// held back (read when the error fired), and the callbacks of the next step.
// One report is one EPISODE — loop errors from one tab less than a second
// apart — with how many it raised and for how long. Traced on the page by
// primitives/dom/element-size/resize-loop-trace, described here.

export const RESIZE_LOOP_TARGETS_MAX = 8;
export const RESIZE_LOOP_OBSERVATIONS_MAX = 20;

const ResizeLoopTargetSchema = z.object({
  // `tag#id.class.class.class` — the element itself.
  element: z.string(),
  // The nearest build-stamped component (`Name@file:line`) and source
  // (`file:line`) above it — who drew it.
  owner: z.string().nullable(),
  source: z.string().nullable(),
  // Ancestors to the document root. The loop holds back a notification for
  // an element at or above the depth of the ones just delivered, so the
  // shallowest targets are the ones to look at.
  depth: z.number().int(),
  width: z.number(),
  height: z.number(),
  // False when the element had left the document by the time it was described.
  connected: z.boolean(),
});

// An observation still out of date when the error fired: its notification is
// one the browser held back. `width` / `height` are the size it would report
// then; `reported` the size it last reported (null: never).
const ResizeLoopHeldBackSchema = ResizeLoopTargetSchema.extend({
  site: z.string().nullable(),
  reported: z.object({ width: z.number(), height: z.number() }).nullable(),
});

const ResizeLoopObservationSchema = z.object({
  // The stack frames that created the observer — a library's observer, or
  // the element-size primitive (then the targets' owner is the caller).
  site: z.string().nullable(),
  targets: cappedList(ResizeLoopTargetSchema, { max: RESIZE_LOOP_TARGETS_MAX }),
  omittedTargets: z.number().int(),
});

export const ResizeLoopTraceSchema = z.object({
  pass: cappedList(ResizeLoopObservationSchema, {
    max: RESIZE_LOOP_OBSERVATIONS_MAX,
  }),
  omittedPass: z.number().int(),
  deferred: cappedList(ResizeLoopObservationSchema, {
    max: RESIZE_LOOP_OBSERVATIONS_MAX,
  }),
  omittedDeferred: z.number().int(),
  // Absent on reports filed before the tracer read them (2026-11-27): those
  // were one report per loop error, with no held-back list.
  heldBack: cappedList(ResizeLoopHeldBackSchema, {
    max: RESIZE_LOOP_OBSERVATIONS_MAX,
  }).optional(),
  omittedHeldBack: z.number().int().optional(),
  occurrences: z.number().int().optional(),
  durationMs: z.number().optional(),
});
export type ResizeLoopTrace = z.infer<typeof ResizeLoopTraceSchema>;
type ResizeLoopObservation = z.infer<typeof ResizeLoopObservationSchema>;
type ResizeLoopTarget = z.infer<typeof ResizeLoopTargetSchema>;

/** The trace as markdown, for the crash task an agent investigates. */
export function formatResizeLoopTrace(trace: ResizeLoopTrace): string {
  const lines = ["**ResizeObserver trace**", ""];
  if (trace.occurrences !== undefined && trace.durationMs !== undefined)
    lines.push(
      `One episode: ${trace.occurrences} loop error${trace.occurrences === 1 ? "" : "s"} over ${Math.round(trace.durationMs)} ms (errors less than a second apart; the trace below is its first).`,
      "",
    );
  lines.push(
    "A callback in the first list resized an element at or above the depth of the elements just delivered; that element's notification was held back to the next frame. `site` is where the observer was created.",
    "",
    "_Observer callbacks in the step that raised it:_",
    ...observations(trace.pass, trace.omittedPass),
  );
  if (trace.heldBack !== undefined) {
    lines.push(
      "",
      "_Held back — observations still out of date when the error fired (the shallowest is the loop's):_",
    );
    if (trace.heldBack.length === 0) lines.push("- (none)");
    for (const h of trace.heldBack) {
      const was = h.reported
        ? `${Math.round(h.reported.width)}×${Math.round(h.reported.height)}`
        : "never reported";
      lines.push(
        `- ${target(h)} (was ${was}) — site: ${h.site ? h.site.split("\n").join(" ← ") : "unknown"}`,
      );
    }
    if ((trace.omittedHeldBack ?? 0) > 0)
      lines.push(`- … ${trace.omittedHeldBack} more`);
  }
  lines.push(
    "",
    "_Delivered on the next frame (the held-back notifications, and whatever else resized):_",
    ...observations(trace.deferred, trace.omittedDeferred),
  );
  return lines.join("\n");
}

function observations(
  list: readonly ResizeLoopObservation[],
  omitted: number,
): string[] {
  if (list.length === 0) return ["- (none)"];
  const lines: string[] = [];
  for (const o of list) {
    lines.push(
      `- site: ${o.site ? o.site.split("\n").join(" ← ") : "unknown"}`,
    );
    for (const t of o.targets) lines.push(`  - ${target(t)}`);
    if (o.omittedTargets > 0) lines.push(`  - … ${o.omittedTargets} more`);
  }
  if (omitted > 0) lines.push(`- … ${omitted} more callbacks`);
  return lines;
}

function target(t: ResizeLoopTarget): string {
  const who = [t.owner, t.source].filter(Boolean).join(" · ");
  const gone = t.connected ? "" : " (detached)";
  return `depth ${t.depth} \`${t.element}\` ${Math.round(t.width)}×${Math.round(t.height)}${gone}${who ? ` — ${who}` : ""}`;
}

/**
 * What a loop IS, for its report's fingerprint: the observation the browser
 * held back that sits shallowest (the loop's — see the trace's `heldBack`),
 * named by who drew its element (its build-stamped source, else its owner,
 * else the element). Line numbers, generated ids and the marks a size-fitted
 * report leaves in a cut string are dropped, so an edit, a remount or a larger
 * trace keeps the row; among several at that depth, the first by name, so
 * mount order does not choose. Null when the trace names nothing held back:
 * the message is all the report has then.
 *
 * Without it every loop error, which has no stack, was fingerprinted by its
 * message alone: every loop on every page — a popover's, a virtual list's, a
 * transcript's — shared one row (report-1795480778-ddn9y9), so a fixed loop's
 * row read "regressed" whenever any other loop fired. The observer's creation
 * site is left out: a fitted report cuts it mid-frame, and Safari and Firefox
 * spell its frames differently.
 */
export function resizeLoopIdentity(trace: ResizeLoopTrace): string | null {
  const held = trace.heldBack ?? [];
  if (held.length === 0) return null;
  const depth = Math.min(...held.map((h) => h.depth));
  return held
    .filter((h) => h.depth === depth)
    .map(drawnBy)
    .sort()[0]!;
}

function drawnBy(h: ResizeLoopTarget): string {
  const who = h.source ?? h.owner ?? h.element.replace(/#[^.]*/, "");
  return who
    .replace(/\s*… \[[\d,]+ chars trimmed\] …\s*/g, "…")
    .replace(/:\d+$/, "");
}
