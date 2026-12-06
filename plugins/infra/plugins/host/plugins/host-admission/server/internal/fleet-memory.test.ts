import { afterEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AppPath } from "@plugins/infra/plugins/host-fs/plugins/user-path/core";
import {
  cpuBudget,
  laneCapacity,
  PER_UNIT_BYTES,
  type FleetAdmission,
  type FleetMemoryReading,
} from "@plugins/infra/plugins/host/plugins/host-admission/core";
import {
  claimUnmeasuredEpisode,
  fleetCapacity,
  publishFleetMemory,
  type FleetDirs,
} from "./fleet-memory";
import { publishCpuHolder } from "./holders";

// The feed against a throwaway directory — never the host's real reading,
// which every cpu grant on the box is sized from.

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});
function tempDir(): AppPath {
  const d = mkdtempSync(join(tmpdir(), "fleet-memory-"));
  dirs.push(d);
  return d as AppPath;
}
// The reading's directory, with the holder markers beside it.
function dirsOf(dir: AppPath): FleetDirs {
  return { reading: dir, holders: join(dir, "holders") as AppPath };
}

// A reading of THIS host that leaves room for exactly `slots` (≤ B) slots.
function readingFor(slots: number, sampledAt = Date.now()): FleetMemoryReading {
  return {
    sampledAt,
    sleep: null,
    ramBytes: 1_000e9,
    wiredBytes: 0,
    otherBytes: 1_000e9 - slots * PER_UNIT_BYTES - 1,
    opsBytes: 0,
    heldUnits: 0,
    holders: [],
    workReserves: {},
    freeBytes: null,
    pageInsPerSec: null,
  };
}

function nextMove(): {
  onMove: (c: number) => void;
  moved: Promise<number>;
} {
  let resolve!: (c: number) => void;
  const moved = new Promise<number>((r) => (resolve = r));
  return { onMove: (c) => resolve(c), moved };
}

const B = cpuBudget().B;

test("a waiter hears the window widen when a new reading is written", async () => {
  if (B < 3) return; // the host's own ceiling bounds the window
  const dir = tempDir();
  await publishFleetMemory(readingFor(1), dir);
  const seen: FleetAdmission[] = [];
  const feed = fleetCapacity("interactive", (a) => seen.push(a), dirsOf(dir));
  const { onMove, moved } = nextMove();
  const follow = await feed.follow(onMove, (err) => {
    throw err;
  });
  expect(follow.capacity).toBe(laneCapacity(1, "interactive"));

  await publishFleetMemory(readingFor(3), dir);
  expect(await moved).toBe(3);
  expect(seen.map((a) => a.kind)).toEqual(["measured", "measured"]);
  await follow.stop();
});

test("no reading: the unmeasured floor, and a first reading moves it", async () => {
  const dir = tempDir();
  const seen: FleetAdmission[] = [];
  const feed = fleetCapacity("background", (a) => seen.push(a), dirsOf(dir));
  const { onMove, moved } = nextMove();
  const follow = await feed.follow(onMove, (err) => {
    throw err;
  });
  expect(follow.capacity).toBe(1);
  expect(seen[0]).toMatchObject({ kind: "unmeasured", cause: "absent" });

  await publishFleetMemory(readingFor(B), dir);
  expect(await moved).toBe(laneCapacity(B, "background"));
  await follow.stop();
});

test("a reading whose lease runs out turns the feed unmeasured with no write", async () => {
  if (B < 3) return;
  const dir = tempDir();
  // Written 119.8 s ago: its 120 s lease ends in ~200 ms.
  await publishFleetMemory(readingFor(B, Date.now() - 119_800), dir);
  const seen: FleetAdmission[] = [];
  const feed = fleetCapacity("interactive", (a) => seen.push(a), dirsOf(dir));
  const { onMove, moved } = nextMove();
  const follow = await feed.follow(onMove, (err) => {
    throw err;
  });
  expect(follow.capacity).toBe(B);
  expect(await moved).toBe(2);
  expect(seen.at(-1)).toMatchObject({ kind: "unmeasured", cause: "stale" });
  await follow.stop();
});

test.skipIf(B < 4)(
  "a share admitted after the reading is booked its reservation at once (2026-11-27 02:34)",
  async () => {
    const dir = tempDir();
    const dirs = dirsOf(dir);
    // Room for 4 slots; a build's measured reservation is 8.1 GB.
    await publishFleetMemory(
      { ...readingFor(4), workReserves: { build: 8.1e9 } },
      dir,
    );
    const seen: FleetAdmission[] = [];
    const feed = fleetCapacity("interactive", (a) => seen.push(a), dirs);
    const { onMove, moved } = nextMove();
    const follow = await feed.follow(onMove, (err) => {
      throw err;
    });
    expect(follow.capacity).toBe(4);
    // A 1-slot build is admitted before the next reading: it holds its slot
    // and is booked 8.1 GB of the 14.4 GB, which leaves one more quantum —
    // a window of 2, not 4 (its slot, one more).
    const held = await publishCpuHolder(
      { work: "build", units: 1, lane: "background", since: Date.now() },
      dirs.holders,
    );
    expect(await moved).toBe(2);
    const last = seen.at(-1);
    expect(last?.kind === "measured" && last.window.admittedBytes).toBe(8.1e9);
    await held.release();
    await follow.stop();
  },
);

test.skipIf(B < 4)(
  "a holder the reading already measured is not booked twice",
  async () => {
    const dir = tempDir();
    const dirs = dirsOf(dir);
    const since = Date.now();
    const held = await publishCpuHolder(
      { work: "build", units: 1, lane: "background", since },
      dirs.holders,
    );
    await publishFleetMemory(
      {
        ...readingFor(4),
        heldUnits: 1,
        holders: [
          {
            pid: process.pid,
            since,
            work: "build",
            units: 1,
            bytes: 0,
            reserveBytes: 0,
            reserveBasis: "measured",
          },
        ],
        workReserves: { build: 8.1e9 },
      },
      dir,
    );
    const seen: FleetAdmission[] = [];
    const follow = await fleetCapacity(
      "interactive",
      (a) => seen.push(a),
      dirs,
    ).follow(
      () => {},
      (err) => {
        throw err;
      },
    );
    expect(follow.capacity).toBe(5);
    expect(seen[0]?.kind === "measured" && seen[0].window.admitted).toBe(0);
    await held.release();
    await follow.stop();
  },
);

test("a malformed reading fails the follow, loudly", async () => {
  const dir = tempDir();
  await publishFleetMemory(readingFor(1), dir);
  const feed = fleetCapacity("interactive", () => {}, dirsOf(dir));
  let fail!: (err: unknown) => void;
  const failed = new Promise<unknown>((r) => (fail = r));
  const follow = await feed.follow(() => {}, fail);
  await Bun.write(join(dir, "fleet-memory.json"), "{not json");
  expect(await failed).toBeInstanceOf(SyntaxError);
  await follow.stop();
});

test("an unmeasured episode is claimed once host-wide, a new one again", async () => {
  const dir = tempDir();
  const stale = (sampledAt: number) =>
    ({
      kind: "unmeasured",
      cause: "stale",
      ageMs: 200_000,
      sampledAt,
      slots: 2,
    }) as const;
  expect(await claimUnmeasuredEpisode(stale(1), dir)).toBe(true);
  expect(await claimUnmeasuredEpisode(stale(1), dir)).toBe(false);
  expect(await claimUnmeasuredEpisode(stale(2), dir)).toBe(true);
  const absent = {
    kind: "unmeasured",
    cause: "absent",
    ageMs: null,
    sampledAt: null,
    slots: 2,
  } as const;
  expect(await claimUnmeasuredEpisode(absent, dir)).toBe(true);
  expect(await claimUnmeasuredEpisode(absent, dir)).toBe(false);
});
