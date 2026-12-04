// Compares two `geometry.json` written by `surface-shots.ts` (two deploys,
// the same screens): per screen, the boxes that moved or changed size, and
// the ones only one side drew. Boxes are matched by what they are (tag and
// text) and their order among boxes of the same name.
//
// Usage:
//   ./equin run plugins/primitives/plugins/css/plugins/surface-parts/e2e/surface-diff.ts \
//     --before "$EQUIN_SCRATCH/before" --after "$EQUIN_SCRATCH/after"

import { readFileSync } from "node:fs";
import { z } from "zod";
import { arg } from "@plugins/framework/plugins/tooling/plugins/e2e-harness/e2e";
import type { E2eScript } from "@plugins/framework/plugins/tooling/plugins/e2e-harness/core";

export const e2e = {
  kind: "tool",
  target: "none",
  writes: false,
  run: { manual: ["arguments"], why: "Needs two capture directories." },
} satisfies E2eScript;

const boxSchema = z.tuple([
  z.string(),
  z.number(),
  z.number(),
  z.number(),
  z.number(),
]);
const fileSchema = z.record(z.string(), z.array(boxSchema));
type Box = z.infer<typeof boxSchema>;

const before = arg("before", "");
const after = arg("after", "");
if (before === "" || after === "")
  throw new Error("surface-diff: --before and --after are required");
const read = (dir: string) =>
  fileSchema.parse(JSON.parse(readFileSync(`${dir}/geometry.json`, "utf8")));
const a = read(before);
const b = read(after);

function byName(boxes: Box[]): Map<string, Box[]> {
  const map = new Map<string, Box[]>();
  for (const box of boxes) {
    const list = map.get(box[0]);
    if (list) list.push(box);
    else map.set(box[0], [box]);
  }
  return map;
}

for (const name of new Set([...Object.keys(a), ...Object.keys(b)])) {
  const left = a[name];
  const right = b[name];
  if (left === undefined || right === undefined) {
    console.log(`${name}: only on ${left === undefined ? "after" : "before"}`);
    continue;
  }
  const l = byName(left);
  const r = byName(right);
  const moved: string[] = [];
  const unmatched: string[] = [];
  let matched = 0;
  let worst = 0;
  for (const key of new Set([...l.keys(), ...r.keys()])) {
    const lb = l.get(key) ?? [];
    const rb = r.get(key) ?? [];
    if (lb.length !== rb.length) {
      unmatched.push(`${key} (${lb.length} → ${rb.length})`);
      continue;
    }
    lb.forEach((box, i) => {
      const other = rb[i];
      if (other === undefined) return;
      matched++;
      const d = [1, 2, 3, 4].map(
        (k) => (other[k] as number) - (box[k] as number),
      );
      const max = Math.max(...d.map(Math.abs));
      if (max > 0) {
        worst = Math.max(worst, max);
        moved.push(
          `${key}: x ${d[0]} y ${d[1]} w ${d[2]} h ${d[3]} (was ${box.slice(1).join(",")})`,
        );
      }
    });
  }
  console.log(
    `${name}: ${matched} matched, ${moved.length} moved (max ${worst}px), ${unmatched.length} unmatched`,
  );
  for (const line of moved.slice(0, 25)) console.log(`  moved   ${line}`);
  if (moved.length > 25) console.log(`  … ${moved.length - 25} more moved`);
  for (const line of unmatched.slice(0, 12)) console.log(`  differs ${line}`);
  if (unmatched.length > 12)
    console.log(`  … ${unmatched.length - 12} more differ`);
}
