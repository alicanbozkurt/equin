import {
  BACKGROUND_PRIORITY,
  type Demotion,
  type ProcessEntry,
} from "@plugins/packages/plugins/proc-table/core";
import {
  CPU_HOGS_MAX,
  CPU_OWNERS_MAX,
  CPU_SATURATION_THRESHOLDS,
  type CpuAction,
  type CpuHog,
  type CpuOwner,
  type CpuReading,
  type CpuSaturation,
  type CpuSaturationOwner,
} from "@plugins/debug/plugins/sentinel/plugins/status-file/core";

// The CPU saturation backstop — pure, fed one process table per sentinel tick
// (worker/entry.ts reads it through packages/proc-table: syscalls, no spawn).
//
// It measures what starves darwinbg: CPU held by NORMAL-priority processes
// (base priority above 4), summed over a trailing minute, against the cores.
// When that holds ≥ 80 % of the cores it raises, names the busiest processes
// with the agent conversation each descends from, and moves every busy one an
// agent owns to darwinbg (`ports.demote`) — that tick and every tick after,
// until it clears under 60 %. Processes no agent owns (the user's apps,
// backends, orphans) are named and left alone. Bounds and their data:
// CPU_SATURATION_THRESHOLDS (status-file core).
//
// Why demote, not kill: darwinbg work runs below every normal-priority
// thread, on the efficiency cores, so the starved background threads get
// their turn back while the agent's work keeps running (slower) and nothing
// is lost. It is one-way: nothing lifts the demoted process back.

/** What the tracker does outside its arithmetic. */
export interface SaturationPorts {
  /** A process's argv[0] (an agent's conversation id is there), or null. */
  argv0Of(pid: number): string | null;
  /** The highest base priority among a process's threads, or null (gone). */
  priorityOf(pid: number): number | null;
  demote(pid: number): Demotion;
}

/** What one tick changed. */
export type SaturationEvent =
  | { kind: "raised"; saturation: CpuSaturation; reading: CpuReading }
  /** Raised already, and this tick demoted more processes (`newly`). */
  | {
      kind: "demoted";
      saturation: CpuSaturation;
      reading: CpuReading;
      newly: CpuHog[];
    }
  | { kind: "cleared"; since: number; wall: number; demoted: number };

export interface SaturationStep {
  reading: CpuReading;
  event: SaturationEvent | null;
}

export interface CpuSaturationTracker {
  feed(
    processes: readonly ProcessEntry[],
    nowMs: number,
    wall: number,
  ): SaturationStep;
}

interface Tick {
  /** When the tick's interval began and ended (monotonic ms). */
  fromMs: number;
  toMs: number;
  /** Normal-priority CPU per process over the interval, ns (busy ones only). */
  byKey: Map<string, number>;
}

const keyOf = (p: ProcessEntry): string =>
  `${String(p.pid)}:${String(p.startUs)}`;

/**
 * The conversation id a Claude Code process carries in its argv[0]
 * (`…/conv-<id>/bin/equin · conv-<id> · <title>`, packages/process-name; the
 * legacy `claude-<id>` spelling too).
 */
export function conversationOfArgv0(argv0: string): string | null {
  const m = /equin · ((?:conv|claude)-[0-9]+-[a-z0-9]+)/.exec(argv0);
  return m ? m[1]! : null;
}

/**
 * Whose argv[0] is worth reading: an agent's Claude Code process is named
 * `claude` by the kernel (its launcher execs the bundled binary), a process
 * named by packages/process-name `equin · …`.
 */
const mayBeAgent = (p: ProcessEntry): boolean =>
  p.name === "claude" || p.name.startsWith("equin · ");
const ANCESTRY_MAX = 64;
/**
 * Below this share of a core over a tick a process's priority is not read
 * (two syscalls and one per thread): it cannot matter to an 80 %-of-cores
 * bar, and a busy host has a couple hundred such processes.
 */
const READ_FLOOR_CORES = 0.01;

export function createCpuSaturationTracker(opts: {
  cores: number;
  ports: SaturationPorts;
  thresholds?: typeof CPU_SATURATION_THRESHOLDS;
}): CpuSaturationTracker {
  const t = opts.thresholds ?? CPU_SATURATION_THRESHOLDS;
  const { cores, ports } = opts;
  let prev: Map<string, number> | null = null;
  let prevMs = 0;
  let prevWall = 0;
  const ticks: Tick[] = [];
  let raised: { since: number; demoted: number } | null = null;
  // Conversation of a process, by identity (its argv[0] is set at exec).
  const conversationCache = new Map<string, string | null>();
  // Each process's priority as last read, by identity.
  const priorities = new Map<string, number>();

  function conversationOf(p: ProcessEntry): string | null {
    if (!mayBeAgent(p)) return null;
    const key = keyOf(p);
    if (!conversationCache.has(key)) {
      const argv0 = ports.argv0Of(p.pid);
      // A failed read is not cached: it is retried on the next tick, so one
      // transient miss never exempts a tree for the process's whole life.
      if (argv0 === null) return null;
      conversationCache.set(key, conversationOfArgv0(argv0));
    }
    return conversationCache.get(key)!;
  }

  /** `p`'s priority now (read once per tick at most), or null when gone. */
  function priorityNow(
    p: ProcessEntry,
    readThisTick: Set<string>,
  ): number | null {
    const key = keyOf(p);
    if (!readThisTick.has(key)) {
      readThisTick.add(key);
      const read = ports.priorityOf(p.pid);
      if (read === null) priorities.delete(key);
      else priorities.set(key, read);
    }
    return priorities.get(key) ?? null;
  }

  /** The conversation `p` descends from (itself excluded), else other. */
  function ownerOf(
    p: ProcessEntry,
    byPid: Map<number, ProcessEntry>,
  ): CpuOwner {
    let cur = byPid.get(p.ppid);
    for (let i = 0; cur && i < ANCESTRY_MAX; i++) {
      const conversationId = conversationOf(cur);
      if (conversationId !== null) return { kind: "agent", conversationId };
      if (cur.ppid === cur.pid || cur.ppid <= 1) break;
      cur = byPid.get(cur.ppid);
    }
    return { kind: "other" };
  }

  function window(): { spanMs: number; byKey: Map<string, number> } {
    const byKey = new Map<string, number>();
    for (const tick of ticks)
      for (const [k, ns] of tick.byKey) byKey.set(k, (byKey.get(k) ?? 0) + ns);
    const spanMs =
      ticks.length === 0 ? 0 : ticks.at(-1)!.toMs - ticks[0]!.fromMs;
    return { spanMs, byKey };
  }

  return {
    feed(processes, nowMs, wall) {
      const cpu = new Map<string, number>();
      const byKey = new Map<string, ProcessEntry>();
      for (const p of processes) {
        cpu.set(keyOf(p), p.cpuNs);
        byKey.set(keyOf(p), p);
      }
      const readThisTick = new Set<string>();
      if (prev !== null) {
        const busy = new Map<string, number>();
        const floorNs = READ_FLOOR_CORES * (nowMs - prevMs) * 1e6;
        for (const p of processes) {
          const before = prev.get(keyOf(p));
          // Seen last tick: its delta. New since: all of it, if it started
          // inside the interval (else it was merely unreadable last tick).
          const delta =
            before !== undefined
              ? p.cpuNs - before
              : p.startUs / 1000 >= prevWall
                ? p.cpuNs
                : 0;
          if (delta < floorNs) continue;
          const priority = priorityNow(p, readThisTick);
          if (priority !== null && priority > BACKGROUND_PRIORITY)
            busy.set(keyOf(p), delta);
        }
        ticks.push({ fromMs: prevMs, toMs: nowMs, byKey: busy });
        // The newest tick always stays: a gap longer than the window (a
        // starved worker) must not empty it and read as a sudden calm.
        while (ticks.length > 1 && nowMs - ticks[0]!.fromMs > t.windowMs)
          ticks.shift();
        // Identities gone from the table are dropped with them.
        for (const key of priorities.keys())
          if (!cpu.has(key)) priorities.delete(key);
        for (const key of conversationCache.keys())
          if (!cpu.has(key)) conversationCache.delete(key);
      }
      prev = cpu;
      prevMs = nowMs;
      prevWall = wall;

      const { spanMs, byKey: used } = window();
      const coresOf = (ns: number) => (spanMs > 0 ? ns / 1e6 / spanMs : 0);
      let totalNs = 0;
      for (const ns of used.values()) totalNs += ns;
      const foregroundCores = coresOf(totalNs);

      const reading = (saturated: CpuSaturation | null): CpuReading => ({
        cores,
        foregroundCores,
        windowMs: spanMs,
        saturated,
      });

      let justRaised = false;
      if (raised === null) {
        if (spanMs < t.minSpanMs || foregroundCores < t.raiseFraction * cores)
          return { reading: reading(null), event: null };
        raised = { since: wall, demoted: 0 };
        justRaised = true;
      } else if (
        spanMs >= t.minSpanMs &&
        foregroundCores < t.clearFraction * cores
      ) {
        const ended = raised;
        raised = null;
        return {
          reading: reading(null),
          event: {
            kind: "cleared",
            since: ended.since,
            wall,
            demoted: ended.demoted,
          },
        };
      }

      // Raised: name the busy normal-priority processes still alive, busiest
      // first, and move every one an agent owns to the background.
      const byPid = new Map(processes.map((p) => [p.pid, p]));
      const hot = [...used]
        .map(([k, ns]) => ({ p: byKey.get(k), cores: coresOf(ns) }))
        .filter(
          (h): h is { p: ProcessEntry; cores: number } =>
            h.p !== undefined && h.cores >= t.hogCores,
        )
        .sort((a, b) => b.cores - a.cores);
      const hogs: CpuHog[] = [];
      const newly: CpuHog[] = [];
      const owners = new Map<string, CpuSaturationOwner>();
      for (const { p, cores: c } of hot) {
        const owner = ownerOf(p, byPid);
        const priority = priorityNow(p, readThisTick);
        let action: CpuAction;
        if (priority === null) action = "gone";
        else if (priority <= BACKGROUND_PRIORITY) action = "already-background";
        else if (owner.kind !== "agent") action = "left";
        else {
          const d = ports.demote(p.pid);
          action =
            d.kind === "demoted"
              ? "demoted"
              : d.kind === "already-background"
                ? "already-background"
                : d.kind === "gone"
                  ? "gone"
                  : "failed";
        }
        const hog: CpuHog = {
          pid: p.pid,
          name: p.name,
          cores: c,
          owner,
          action,
        };
        if (action === "demoted") {
          raised.demoted++;
          newly.push(hog);
        }
        hogs.push(hog);
        if (owner.kind === "agent") {
          const o = owners.get(owner.conversationId) ?? {
            conversationId: owner.conversationId,
            processes: 0,
            demoted: 0,
            cores: 0,
          };
          o.processes++;
          if (action === "demoted") o.demoted++;
          o.cores += c;
          owners.set(owner.conversationId, o);
        }
      }
      const saturation: CpuSaturation = {
        since: raised.since,
        owners: [...owners.values()]
          .sort((a, b) => b.cores - a.cores)
          .slice(0, CPU_OWNERS_MAX),
        hogs: hogs.slice(0, CPU_HOGS_MAX),
        moreHogs: Math.max(0, hogs.length - CPU_HOGS_MAX),
        demoted: raised.demoted,
      };
      const r = reading(saturation);
      if (justRaised)
        return {
          reading: r,
          event: { kind: "raised", saturation, reading: r },
        };
      return {
        reading: r,
        event:
          newly.length > 0
            ? { kind: "demoted", saturation, reading: r, newly }
            : null,
      };
    },
  };
}
