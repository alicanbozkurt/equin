import { gte, min, sql } from "drizzle-orm";
import { db, writeAtomically } from "@plugins/database/server";
import { createCoalescer } from "@plugins/packages/plugins/coalesce/core";
import { wallNow } from "@plugins/packages/plugins/deadline/core";
import { recordReport } from "@plugins/reports/plugins/engine/server";
import {
  LOOKBACK_MS,
  RefusalWatch,
  UNUSUAL_REFUSAL_KIND,
  unusualRefusalMessage,
  WINDOW_MS,
  type Observation,
  type UnusualRefusalPayload,
} from "@plugins/debug/plugins/http-refusals/core";
import {
  refusalObservations,
  type RefusalObservation,
} from "@plugins/debug/plugins/http-refusals/server";
import { _httpRefusalHours, _httpRefusalKeys } from "./tables";

// The unusual-refusals watch on the serving backend. Event-driven, no
// schedule: it subscribes to `refusalObservations`, which `recordRefusal`
// emits for every 4xx as it is answered. The rule is core's (`judgeRefusal`,
// through `RefusalWatch`); this file gives the watch a memory — hydrated once
// from this database's `http_refusal_keys` / `http_refusal_hours`, its changes
// written back after each batch — and files what it finds.
//
// Refusals are folded into one batch while the previous one is being written
// (a coalescer), so a storm of thousands costs a handful of upserts.

let watch: Promise<RefusalWatch> | null = null;

async function hydrate(): Promise<RefusalWatch> {
  const since = new Date(wallNow("lookback") - LOOKBACK_MS - 2 * WINDOW_MS);
  const [keys, hours, [start]] = await Promise.all([
    db
      .select()
      .from(_httpRefusalKeys)
      .where(gte(_httpRefusalKeys.lastSeen, since)),
    db
      .select()
      .from(_httpRefusalHours)
      .where(gte(_httpRefusalHours.hour, since)),
    db
      .select({ since: min(_httpRefusalKeys.firstSeen) })
      .from(_httpRefusalKeys),
  ]);
  return new RefusalWatch({
    since: start?.since?.getTime() ?? null,
    keys: keys.map((k) => ({
      key: k.key,
      route: k.route,
      status: k.status,
      kind: k.kind,
      firstSeen: k.firstSeen.getTime(),
      lastSeen: k.lastSeen.getTime(),
      episodeUntil: k.episodeUntil?.getTime() ?? null,
    })),
    hours: hours.map((h) => ({
      key: h.key,
      hour: h.hour.getTime(),
      count: h.count,
    })),
  });
}

const batches = createCoalescer<RefusalObservation>({
  name: "http-refusals.unusual-watch",
  run: async (items) => {
    // A failed hydrate fails this batch loudly (its refusals are not
    // counted) and is tried again by the next one.
    watch ??= hydrate().catch((err: unknown) => {
      watch = null;
      throw err;
    });
    const w = await watch;
    const findings: Observation[] = [];
    for (const { line, t } of items) {
      const obs = w.observe(line, t);
      if (obs.finding) findings.push(obs);
    }
    // File first, each on its own: a report is never lost to a failed write
    // of the counts, nor to another report's failure. A restart before the
    // episode is written can file one again, as another occurrence of the
    // same report (one fingerprint per key).
    const filed = await Promise.allSettled(
      findings.map((obs) => {
        const data = payloadOf(obs);
        return recordReport({
          kind: UNUSUAL_REFUSAL_KIND,
          source: "server-refusal-watch",
          data,
          message: unusualRefusalMessage(data),
        });
      }),
    );
    const changes = w.takeChanges();
    try {
      await persist(changes);
    } catch (err) {
      // Not written: the next batch writes them with its own.
      w.restoreChanges(changes);
      throw err;
    }
    const failed = filed.find((r) => r.status === "rejected");
    if (failed) throw failed.reason;
  },
});

async function persist({
  keys,
  hourDeltas,
}: ReturnType<RefusalWatch["takeChanges"]>): Promise<void> {
  // One statement: the two upserts touch different tables and read nothing.
  const writes = [];
  if (keys.length > 0)
    writes.push(
      db
        .insert(_httpRefusalKeys)
        .values(
          keys.map((k) => ({
            key: k.key,
            route: k.route,
            status: k.status,
            kind: k.kind,
            firstSeen: new Date(k.firstSeen),
            lastSeen: new Date(k.lastSeen),
            episodeUntil:
              k.episodeUntil === null ? null : new Date(k.episodeUntil),
          })),
        )
        .onConflictDoUpdate({
          target: _httpRefusalKeys.key,
          set: {
            firstSeen: sql`least(${_httpRefusalKeys.firstSeen}, excluded.first_seen)`,
            lastSeen: sql`greatest(${_httpRefusalKeys.lastSeen}, excluded.last_seen)`,
            episodeUntil: sql`excluded.episode_until`,
          },
        }),
    );
  if (hourDeltas.length > 0)
    writes.push(
      db
        .insert(_httpRefusalHours)
        .values(
          hourDeltas.map((h) => ({
            key: h.key,
            hour: new Date(h.hour),
            count: h.count,
          })),
        )
        .onConflictDoUpdate({
          target: [_httpRefusalHours.key, _httpRefusalHours.hour],
          set: { count: sql`${_httpRefusalHours.count} + excluded.count` },
        }),
    );
  await writeAtomically(db, writes);
}

function payloadOf(obs: Observation): UnusualRefusalPayload {
  const f = obs.finding!;
  return {
    key: obs.key.key,
    route: obs.key.route,
    status: obs.key.status,
    kind: obs.key.kind,
    trigger: f.trigger,
    windowCount: obs.windowCount,
    ...(f.trigger === "unusual"
      ? { normalBusyHour: f.normalBusyHour, threshold: f.threshold }
      : {}),
    previousSeen: obs.previousSeen,
    samples: [...obs.samples],
  };
}

/**
 * Start watching (the plugin's `onReady`): every refusal from here on is
 * judged. Refusals answered before it are logged but not judged.
 */
let subscribed = false;
export function startRefusalWatch(): void {
  // A second boot of the same graph in one process must not count twice.
  if (subscribed) return;
  subscribed = true;
  refusalObservations.subscribe((o) => batches.trigger([o]));
}
