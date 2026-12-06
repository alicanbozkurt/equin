// Replay a worktree's http-refusals log through the unusual-refusals rule and
// print what it would have reported, and when.
// Usage:
//   ./equin run plugins/debug/plugins/http-refusals/scripts/replay.ts [worktree] (default: main)
//
// Reads the log's rotated files oldest first, then the live one, and folds
// every line through the same RefusalWatch the serving backend runs, starting
// from an empty database (so the first 24 h are its warm-up). Read-only.
import {
  existsSync,
  readFileSync,
} from "@plugins/packages/plugins/timed-fs/core";
import { logsDirFor } from "@plugins/primitives/plugins/log-channels/plugins/log-files/server";
import { RefusalLineSchema, RefusalWatch, WARMUP_MS } from "../core";
import { z } from "zod";
import { MAIN_WORKTREE_NAME } from "@plugins/infra/plugins/namespace/core";

const EnvelopeSchema = z.object({ t: z.number(), line: z.string() });

const worktree = process.argv[2] ?? MAIN_WORKTREE_NAME;
const base = `${logsDirFor(worktree)}/http-refusals.jsonl`;
const files = [`${base}.2`, `${base}.1`, base].filter((f) => existsSync(f));
if (files.length === 0)
  throw new Error(`no http-refusals log for ${worktree} at ${base}`);

const watch = new RefusalWatch();
const stamp = (t: number) =>
  new Date(t).toISOString().slice(0, 16).replace("T", " ");
let lines = 0;
let first: number | null = null;
let last = 0;
const fired: string[] = [];
for (const file of files) {
  for (const raw of readFileSync(file, "utf8").split("\n")) {
    if (raw === "") continue;
    const env = EnvelopeSchema.parse(JSON.parse(raw));
    const line = RefusalLineSchema.parse(JSON.parse(env.line));
    lines++;
    first ??= env.t;
    last = env.t;
    const obs = watch.observe(line, env.t);
    if (!obs.finding) continue;
    const f = obs.finding;
    const why =
      f.trigger === "new"
        ? "new"
        : `unusual: ${obs.windowCount}/h vs normal busy hour ${f.normalBusyHour} (threshold ${f.threshold})`;
    const sample = obs.samples.at(-1)!;
    fired.push(
      `${stamp(env.t)}  ${obs.key.key}\n    ${why}\n    e.g. ${sample.path} — ${(sample.message ?? "(empty body)").slice(0, 140)}`,
    );
  }
}

console.log(
  `${lines} refusals, ${stamp(first!)} → ${stamp(last)} UTC (warm-up until ${stamp(first! + WARMUP_MS)})`,
);
console.log(`${fired.length} reports would have been filed:\n`);
for (const f of fired) console.log(f);
