import { sql } from "drizzle-orm";
import type { DbExecutor } from "@plugins/database/server";
import type { HeldFinding } from "@plugins/debug/plugins/slow-ops/server";
import { foldHeld } from "./fold";
import { _restartCostOps } from "./tables";

/** Add held findings to their restart's rows: one upsert, sums merged in SQL. */
export async function writeHeld(
  exec: DbExecutor,
  boot: string,
  held: readonly HeldFinding[],
): Promise<void> {
  const deltas = foldHeld(held);
  if (deltas.length === 0) return;
  const t = _restartCostOps;
  const add = (c: keyof typeof t._.columns) =>
    sql`${t[c]} + excluded.${sql.identifier(t[c].name)}`;
  await exec
    .insert(t)
    .values(deltas.map((d) => ({ ...d, boot, lastAt: new Date() })))
    .onConflictDoUpdate({
      target: [t.boot, t.source, t.op],
      set: {
        count: add("count"),
        totalMs: add("totalMs"),
        maxMs: sql`greatest(${t.maxMs}, excluded.max_ms)`,
        calls: add("calls"),
        splitMs: add("splitMs"),
        cpuMs: add("cpuMs"),
        stalledMs: add("stalledMs"),
        dbMs: add("dbMs"),
        ioMs: add("ioMs"),
        otherAwaitedMs: add("otherAwaitedMs"),
        queued: sql`${t.queued} or excluded.queued`,
        sample: sql`excluded.sample`,
        lastAt: sql`excluded.last_at`,
      },
    });
}
