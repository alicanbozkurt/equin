import { describe, expect, test } from "bun:test";
import type {
  Demotion,
  ProcessEntry,
} from "@plugins/packages/plugins/proc-table/core";
import {
  conversationOfArgv0,
  createCpuSaturationTracker,
  type SaturationStep,
} from "./cpu-saturation";

// A simulated machine: each process burns `cores` of CPU per second at its
// priority; demoting it drops its priority to 4. Nothing here spins anything.

const CORES = 18;
const TICK_MS = 5_000;
const T0_WALL = 1_796_086_970_000; // 2026-12-01 01:02:50 UTC
const CONV = "conv-1796086391-2817mi";

interface SimProc extends ProcessEntry {
  cores: number;
  /** Its threads' base priority: 4 when darwinbg. */
  priority: number;
}

function proc(
  pid: number,
  ppid: number,
  name: string,
  cores: number,
  priority = 20,
): SimProc {
  return {
    pid,
    ppid,
    uid: 501,
    name,
    startUs: (T0_WALL - 3_600_000) * 1000,
    priority,
    runningThreads: cores > 0 ? 1 : 0,
    cpuNs: 0,
    cores,
  };
}

function machine(procs: SimProc[]) {
  const demoted: number[] = [];
  const tracker = createCpuSaturationTracker({
    cores: CORES,
    ports: {
      // The kernel names Claude Code `claude`; its conversation is argv[0].
      argv0Of: (pid) =>
        pid === 11
          ? `state/sdk-agents/main/${CONV}/bin/equin · ${CONV} · Browser extension`
          : null,
      priorityOf: (pid) => procs.find((q) => q.pid === pid)?.priority ?? null,
      demote: (pid): Demotion => {
        const p = procs.find((q) => q.pid === pid);
        if (!p) return { kind: "gone" };
        if (p.priority <= 4) return { kind: "already-background" };
        const before = p.priority;
        p.priority = 4;
        demoted.push(pid);
        return { kind: "demoted", priorityBefore: before };
      },
    },
  });
  let tick = 0;
  return {
    demoted,
    step(): SaturationStep {
      const nowMs = tick * TICK_MS;
      const wall = T0_WALL + nowMs;
      tick++;
      const out = tracker.feed(
        procs.map((p) => ({ ...p })),
        nowMs,
        wall,
      );
      for (const p of procs) p.cpuNs += p.cores * TICK_MS * 1e6;
      return out;
    },
  };
}

/** The 2026-12-01 01:02 run: an agent's e2e script and its 54 spinners. */
function incident(spinnerParent = 13): SimProc[] {
  const procs = [
    proc(10, 1, "equin · agent", 0.05),
    proc(11, 10, "claude", 0.05),
    proc(12, 11, "zsh", 0),
    proc(13, 12, "equin · run", 0.02),
    proc(50, 1, "Google Chrome Helper (Renderer)", 1, 31),
    proc(60, 1, "equin · server · main", 0.3),
    proc(70, 1, "bun", 2, 4), // a darwinbg build
  ];
  for (let i = 0; i < 54; i++)
    procs.push(proc(100 + i, spinnerParent, "bun", 0.3));
  return procs;
}

describe("cpu saturation", () => {
  test("conversationOfPath reads a Claude Code executable", () => {
    expect(
      conversationOfArgv0(
        `a/sdk-agents/main/${CONV}/bin/equin · ${CONV} · Some title`,
      ),
    ).toBe(CONV);
    expect(conversationOfArgv0("bin/zsh")).toBeNull();
  });

  test("the 12-01 spinners: raised within a minute, every agent spinner demoted, Chrome and backends left", () => {
    const m = machine(incident());
    const steps = Array.from({ length: 13 }, () => m.step());
    const raisedAt = steps.findIndex((s) => s.event?.kind === "raised");
    // The first tick only sets the baseline; the window spans 50 s at tick 10.
    expect(raisedAt).toBe(10);
    const raised = steps[raisedAt]!.event!;
    if (raised.kind !== "raised") throw new Error("unreachable");
    expect(raised.reading.foregroundCores).toBeGreaterThan(17);
    expect(raised.saturation.demoted).toBe(54);
    expect(m.demoted.sort((a, b) => a - b)).toEqual(
      Array.from({ length: 54 }, (_, i) => 100 + i),
    );
    const spinner = raised.saturation.hogs.find((h) => h.pid === 100)!;
    expect(spinner.owner).toEqual({ kind: "agent", conversationId: CONV });
    expect(spinner.action).toBe("demoted");
    const chrome = raised.saturation.hogs.find((h) => h.pid === 50)!;
    expect(chrome.action).toBe("left");
    expect(chrome.owner).toEqual({ kind: "other" });
    // The darwinbg build is never a hog: it starves nobody.
    expect(raised.saturation.hogs.some((h) => h.pid === 70)).toBe(false);
    expect(raised.saturation.hogs.length).toBe(20);
    // 54 spinners, Chrome and main's backend (0.3 core, left: no agent owns it).
    expect(raised.saturation.moreHogs).toBe(36);
    // Every owning conversation, not only those in the top 20.
    expect(raised.saturation.owners).toEqual([
      {
        conversationId: CONV,
        processes: 54,
        demoted: 54,
        cores: expect.any(Number),
      },
    ]);
  });

  test("it clears once the demoted work has left the window, and says how many it moved", () => {
    const m = machine(incident());
    const steps = Array.from({ length: 40 }, () => m.step());
    const cleared = steps.find((s) => s.event?.kind === "cleared")?.event;
    expect(cleared).toEqual({
      kind: "cleared",
      since: T0_WALL + 10 * TICK_MS,
      wall: expect.any(Number),
      demoted: 54,
    });
    expect(steps.filter((s) => s.event?.kind === "raised").length).toBe(1);
  });

  test("a machine saturated by darwinbg work raises nothing", () => {
    const procs = [proc(70, 1, "bun", CORES, 4)];
    const m = machine(procs);
    const steps = Array.from({ length: 20 }, () => m.step());
    expect(steps.every((s) => s.event === null)).toBe(true);
    expect(steps.at(-1)!.reading.foregroundCores).toBe(0);
  });

  test("busy below the bar raises nothing", () => {
    const m = machine([proc(50, 1, "Google Chrome", 0.75 * CORES, 31)]);
    const steps = Array.from({ length: 20 }, () => m.step());
    expect(steps.every((s) => s.event === null)).toBe(true);
    expect(steps.at(-1)!.reading.foregroundCores).toBeCloseTo(0.75 * CORES);
  });

  test("orphaned spinners (their parent died) are named and left: no ancestry, no owner", () => {
    const m = machine(incident(1));
    const steps = Array.from({ length: 12 }, () => m.step());
    const raised = steps.find((s) => s.event?.kind === "raised")!.event!;
    if (raised.kind !== "raised") throw new Error("unreachable");
    expect(raised.saturation.demoted).toBe(0);
    expect(raised.saturation.hogs.every((h) => h.action === "left")).toBe(true);
    expect(m.demoted).toEqual([]);
  });

  test("a hog that starts while raised is demoted on its tick, as a `demoted` event", () => {
    const procs = incident();
    const m = machine(procs);
    for (let i = 0; i < 11; i++) m.step();
    procs.push({
      ...proc(200, 13, "bun", 0.5),
      startUs: (T0_WALL + 11 * TICK_MS + 1) * 1000,
    });
    // Judged over the window like the rest: 0.5 core reaches the 0.1-core bar
    // once it has run ~12 s.
    const steps = Array.from({ length: 4 }, () => m.step());
    const s = steps.find((x) => x.event !== null)!;
    expect(steps.indexOf(s)).toBe(3);
    expect(s.event?.kind).toBe("demoted");
    if (s.event?.kind !== "demoted") throw new Error("unreachable");
    expect(s.event.newly.map((h) => h.pid)).toEqual([200]);
    expect(s.event.saturation.demoted).toBe(55);
  });

  test("a worker starved past the window neither clears nor empties it", () => {
    const procs = incident();
    const tracker = createCpuSaturationTracker({
      cores: CORES,
      ports: {
        argv0Of: () => null,
        priorityOf: (pid) => procs.find((q) => q.pid === pid)?.priority ?? null,
        demote: () => ({ kind: "gone" }),
      },
    });
    const feed = (ms: number) => {
      const out = tracker.feed(
        procs.map((p) => ({ ...p })),
        ms,
        T0_WALL + ms,
      );
      return out;
    };
    let ms = 0;
    for (const p of procs) p.cpuNs = 0;
    let last = feed(ms);
    for (let i = 0; i < 12; i++) {
      ms += TICK_MS;
      for (const p of procs) p.cpuNs += p.cores * TICK_MS * 1e6;
      last = feed(ms);
    }
    expect(last.reading.saturated).not.toBeNull();
    // 90 s without a tick, the cores still full.
    ms += 90_000;
    for (const p of procs) p.cpuNs += p.cores * 90_000 * 1e6;
    const after = feed(ms);
    expect(after.event).toBeNull();
    expect(after.reading.windowMs).toBe(90_000);
    expect(after.reading.foregroundCores).toBeGreaterThan(17);
  });
});
