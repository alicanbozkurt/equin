import { cpus, totalmem } from "node:os";
import {
  cpuPool,
  listCpuHolders,
  publishFleetMemory,
  readHolderPeaks,
  recordHolderPeak,
} from "@plugins/infra/plugins/host/plugins/host-admission/server";
import { spawnExpectOk } from "@plugins/infra/plugins/spawn/core";
import {
  readHostMemory,
  type HostMemoryIo,
} from "@plugins/packages/plugins/host-memory/core";
import { readFile } from "@plugins/packages/plugins/timed-fs/core";
import { clockStampNow } from "@plugins/packages/plugins/sleep-clock/core";
import { defineTimer } from "@plugins/infra/plugins/background/plugins/timer/server";
import { defineLogSink } from "@plugins/primitives/plugins/log-channels/server";
import { summarizeOwners, type CpuBaseline } from "../../core";
import { readAttributedProcesses } from "./sample";
import { createHolderLedger, measureHolderTrees } from "./holder-ledger";

// Where the machine's CPU and memory went, by owner, persisted every 30 s to
// main's `health-owners` log beside the 10 s host sample (`health-host`,
// debug/health-monitor), so a contention window can be read back as who used
// the machine, not only how loaded it was. The card's on-open reading
// (`sentinel.machine-usage`) answers "now"; this answers "then".
//
// 30 s, not the host sample's 10 s: CPU here is each process's CPU-time delta
// over the window (exact, unlike `ps`'s decaying %cpu), so a longer window
// loses nothing but resolution, and one `ps` of ~1,000 processes costs ~0.1
// CPU-s (measured 2026-11-06).
const SAMPLE_INTERVAL_MS = 30_000;

// The host's memory counters (vm_stat bounded well under the cadence, like
// the host sampler's).
const memoryIo: HostMemoryIo = {
  run: async (argv) => (await spawnExpectOk(argv, { timeoutMs: 5_000 })).stdout,
  readText: (path) => readFile(path, "utf8"),
};

const channel = defineLogSink({
  id: "health-owners",
  description:
    "PERF sink: the machine's CPU (cores, from CPU-time deltas) and memory by owner — Chrome, agent ops, agent browser, agents, backends, Postgres, other — plus the largest processes, every 30 s, for Debug → Health.",
});

let baseline: CpuBaseline | null = null;

// The pages paged back in so far (decompressed from the compressor, plus
// swapped in from disk) at the previous reading, on the monotonic clock (a
// sleep pauses it and the counters alike), so each reading carries the rate
// over its own window — host admission stops counting the file cache as room
// while it is high (PAGING_PAGE_INS_PER_SEC). Swap-ins too: a Linux box
// without zswap pages processes out to disk only, and its decompressions
// stay 0.
let lastPageIns: { count: number; atMs: number } | null = null;

/**
 * Pages paged in per second since the previous reading, or null (first
 * reading, no counters). Called right after the counters are read, so the
 * window is the counters' own.
 */
function pageInRate(
  counters: { decompressions: number; swapIns: number } | null,
): number | null {
  const atMs = performance.now();
  const previous = lastPageIns;
  const count =
    counters === null ? null : counters.decompressions + counters.swapIns;
  lastPageIns = count === null ? null : { count, atMs };
  if (count === null || previous === null) return null;
  const seconds = (atMs - previous.atMs) / 1000;
  // A counter that went back (a wrap) or no time elapsed: no rate, never a
  // negative one.
  if (seconds <= 0 || count < previous.count) return null;
  return (count - previous.count) / seconds;
}

// Each holder's peak, kept across ticks; a holder that ends is written to the
// holder-peak ledger, which the reservations are derived from.
const holderLedger = createHolderLedger({
  readPeaks: async (sinceMs) => {
    const { records, unreadable } = await readHolderPeaks(sinceMs);
    if (unreadable > 0)
      console.error(
        `[machine-usage] the cpu holder-peak ledger has ${unreadable} line(s) this version cannot read (torn, or another version's); reservations are derived from the ${records.length} it can.`,
      );
    return records;
  },
  recordPeak: recordHolderPeak,
  nowMs: () => Date.now(),
});

async function tick(): Promise<void> {
  const attributed = await readAttributedProcesses();
  const { procs, owner, memBytesOf } = attributed;
  const next = summarizeOwners({
    procs,
    owner,
    memBytesOf,
    baseline,
    nowMs: Date.now(),
    cores: cpus().length,
  });
  baseline = next.baseline;
  channel.publish(JSON.stringify(next.sample));
  await publishFleetReading(attributed);
}

// Handed to host admission: what the agent ops use (holders and children alike
// — every running op's whole tree, by footprint) and what everything else on
// the machine holds, beside the kernel's wired memory and the `cpu` slots held.
// Every grant acquire sizes the fleet's window from it (host-admission's
// `fleetWindow`), so the 30 s cadence is admission's too.
//
// "Everything else" is the RAM processes hold machine-wide (host-memory's
// `processBytes`: macOS's anonymous + compressor pages, Linux's AnonPages +
// Shmem) less the ops' share — NOT the sum of the other processes'
// footprints. A footprint counts compressed pages at their uncompressed size,
// so that sum over-counted by what the compressor saves: on 2026-11-13 it read
// ~55 GB for the rest of the machine while processes held ~49 GB in all, and
// shrank the window to one slot (no background op ran) with 21 GB available.
// The ops' share is still their footprint: an op's tree is what admission
// attributes, and over-counting it errs toward the fleet, never the machine.
//
// Each `cpu` share's holder (its marker: pid, kind of work, units) is measured
// on its own process tree, and reserved what its kind of work has been
// recorded to peak at (`holderLedger`) — admission charges each holder its
// measured tree plus room for one of them to reach its reservation, not a
// whole quantum (host-admission `fleetCharge`).
async function publishFleetReading({
  procs,
  holders,
  owner,
  memBytesOf,
  peakBytesOf,
}: Awaited<ReturnType<typeof readAttributedProcesses>>): Promise<void> {
  let opsBytes = 0;
  for (const p of procs) {
    if (owner.get(p.pid) === "agent-ops") opsBytes += memBytesOf(p);
  }
  // The holders charged are those listed BEFORE the slot count and still
  // listed AFTER it, alive in this `ps`: a share released or taken in
  // between, or a marker of a dead pid another reader is reaping, is left to
  // the unrecorded term (a whole quantum per slot `held()` counted) — never
  // credited with slots it may not hold.
  const heldUnits = await cpuPool.held();
  const after = new Set(
    (await listCpuHolders()).map((h) => `${h.pid}:${h.since}`),
  );
  const listed = new Set(procs.map((p) => p.pid));
  const charged = holders.filter(
    (h) => listed.has(h.pid) && after.has(`${h.pid}:${h.since}`),
  );
  const read = await readHostMemory(process.platform, memoryIo);
  // Loud: admission without this reading stays on its one-slot floor, and a
  // silent skip would read as "main's sampler is not running".
  if (read.kind === "unsupported")
    throw new Error(
      `[machine-usage] host memory is not measured on ${read.platform}: host admission has no fleet reading`,
    );
  const memory = read.memory;
  const pageInsPerSec = pageInRate(memory.counters);
  // Both clocks, so admission ages the reading by the time the machine was
  // awake: a nap freezes this sampler and the memory it measures alike.
  const clocks = clockStampNow();
  await publishFleetMemory({
    sampledAt: clocks.wallMs,
    sleep: clocks.sleep,
    ramBytes: totalmem(),
    wiredBytes: memory.kernelBytes,
    // Floored at 0: ops whose footprints exceed what processes hold in all
    // (their pages compressed or shared) leave the rest of the machine nothing
    // to charge — the fleet is then charged that whole footprint, which
    // already exceeds the real total, so the window stays bounded.
    otherBytes: Math.max(0, memory.processBytes - opsBytes),
    opsBytes,
    heldUnits,
    holders: await holderLedger.observe(
      measureHolderTrees(procs, charged, memBytesOf, peakBytesOf),
    ),
    // After `observe`, which refreshes the ledger: what an acquire books a
    // holder admitted before the next reading (its work's reservation).
    workReserves: holderLedger.workReserves(),
    freeBytes: memory.freeBytes,
    pageInsPerSec,
  });
}

// Main-only: the machine is one, so one sampler suffices. A tracked tick (a
// `bg` op): it measures other processes, not the profiler, and its awaits —
// `ps`, the fork-memory worker's walk — are background work nobody waits on.
// Declared invisible until 2026-12-02, its worker wait had no op around it and
// was filed as "a person waited" (report-1796172379-d4ts04).
export const ownerSamplerTimer = defineTimer({
  name: "machine-usage.owner-sampler",
  description:
    "Samples where the machine's CPU and memory go, by owner (Chrome, agent ops, agent browser, agents, backends, Postgres, other), every 30 seconds into the health-owners log that Debug → Health charts, and hands host admission the fleet memory reading (agent ops' footprint, everyone else's, kernel wired memory, cpu slots held) every cpu grant is sized from.",
  everyMs: SAMPLE_INTERVAL_MS,
  mainOnly: true,
  run: tick,
});

export function startOwnerSampler(): void {
  if (ownerSamplerTimer.running) return;
  // A restart's first window would span the stopped gap: start over.
  baseline = null;
  lastPageIns = null;
  ownerSamplerTimer.start();
}

/** Settles once the tick in flight (if any) has finished. */
export function stopOwnerSampler(): Promise<void> {
  ownerSamplerTimer.stop();
  return ownerSamplerTimer.settled();
}
