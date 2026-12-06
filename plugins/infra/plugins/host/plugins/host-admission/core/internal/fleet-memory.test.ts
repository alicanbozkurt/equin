import { clockStamp } from "@plugins/packages/plugins/sleep-clock/plugins/stamp/core";
import { describe, expect, test } from "bun:test";
import {
  cpuBudget,
  grantPriority,
  PER_UNIT_BYTES,
  type HostFacts,
} from "./budget";
import {
  holderReserve,
  peaksByWork,
  shareReserve,
  type HolderReading,
} from "./holders";
import {
  admittedSinceReading,
  fleetAdmission,
  fleetCharge,
  fleetWindow,
  FLEET_MEMORY_LEASE_MS,
  laneCapacity,
  unmeasuredWindow,
  type AdmissionNow,
  type FleetMemoryReading,
} from "./fleet-memory";

// The 64 GB / 18-core box the incidents were measured on: B = 9.
const BOX: HostFacts = { cpus: 18, ramBytes: 68.72e9 };
const GB = 1e9;

function reading(r: Partial<FleetMemoryReading>): FleetMemoryReading {
  return {
    sampledAt: 0,
    sleep: null,
    ramBytes: BOX.ramBytes,
    wiredBytes: 5 * GB,
    otherBytes: 20 * GB,
    opsBytes: 0,
    heldUnits: 0,
    holders: [],
    workReserves: {},
    freeBytes: null,
    pageInsPerSec: null,
    ...r,
  };
}

describe("fleetWindow", () => {
  test("a quiet host gets the whole static ceiling, never more", () => {
    expect(fleetWindow(reading({}), BOX).slots).toBe(9);
  });

  test("the rest of the machine's measured use shrinks it", () => {
    // 68.72 − 5 − 50 = 13.72 GB left → 3 quanta.
    expect(fleetWindow(reading({ otherBytes: 50 * GB }), BOX).slots).toBe(3);
  });

  test("a held slot reserves a quantum before its holder has grown", () => {
    const w = fleetWindow(
      reading({ otherBytes: 50 * GB, heldUnits: 2, opsBytes: 1 * GB }),
      BOX,
    );
    expect(w.chargedBytes).toBe(2 * PER_UNIT_BYTES);
    expect(w.slots).toBe(3);
  });

  test("holders' own memory is charged: measured use above the reservation shrinks it", () => {
    // Two slots held, but the ops (two builds + their nested checks + workers)
    // measure 13 GB: 13.72 − 13 leaves no further quantum, and the window is
    // BELOW what is held, so no new slot is taken until some are released.
    const w = fleetWindow(
      reading({ otherBytes: 50 * GB, heldUnits: 2, opsBytes: 13 * GB }),
      BOX,
    );
    expect(w.chargedBytes).toBe(13 * GB);
    expect(w.slots).toBe(2);
  });

  test("never below one slot, so the line always moves", () => {
    expect(fleetWindow(reading({ otherBytes: 70 * GB }), BOX).slots).toBe(1);
  });

  // The 2026-11-12 overload (main's health-owners log, wired ≈ 5 GB).
  test("04:00:07 — Chrome 38.5 GB, 61.9 GB of non-op use: one slot", () => {
    const w = fleetWindow(
      reading({ otherBytes: 61.9 * GB, opsBytes: 18.7 * GB, heldUnits: 5 }),
      BOX,
    );
    expect(w.slots).toBe(1);
  });

  test("04:24:38 — 42.7 GB non-op, ops at 27.1 GB: no slot beyond those held", () => {
    const w = fleetWindow(
      reading({ otherBytes: 42.7 * GB, opsBytes: 27.1 * GB, heldUnits: 6 }),
      BOX,
    );
    // 21.0 GB left for the fleet, charged 27.1: a 4-slot window under 6 held.
    expect(w.slots).toBe(4);
  });
});

function holder(h: Partial<HolderReading>): HolderReading {
  return {
    work: "build",
    units: 1,
    bytes: 0,
    reserveBytes: PER_UNIT_BYTES,
    reserveBasis: "unmeasured",
    ...h,
  };
}

describe("a holder admitted since the reading", () => {
  const marker = (
    m: Partial<{
      pid: number;
      since: number;
      work: "build" | "test" | "script";
      units: number;
      weightBytes: number;
    }>,
  ) => ({
    v: 1 as const,
    pid: 100,
    since: 1,
    work: "build" as const,
    units: 1,
    lane: "background" as const,
    ...m,
  });

  test("is booked its work's measured reservation, else its weight, else a quantum per unit", () => {
    const r = reading({ workReserves: { build: 8.1 * GB } });
    expect(
      admittedSinceReading(r, [
        marker({}),
        marker({ pid: 101, work: "script", weightBytes: 6 * GB }),
        marker({ pid: 102, work: "test", units: 2 }),
      ]).map((a) => a.reserveBytes),
    ).toEqual([8.1 * GB, 6 * GB, 2 * PER_UNIT_BYTES]);
  });

  test("one the reading measured (same pid and since) is not booked again", () => {
    const r = reading({
      heldUnits: 1,
      holders: [
        {
          pid: 100,
          since: 1,
          work: "build",
          units: 1,
          bytes: 2 * GB,
          reserveBytes: 8.1 * GB,
          reserveBasis: "measured",
        },
      ],
      workReserves: { build: 8.1 * GB },
    });
    expect(admittedSinceReading(r, [marker({})])).toEqual([]);
    // A later share of the same process is a new holder.
    expect(admittedSinceReading(r, [marker({ since: 2 })])).toHaveLength(1);
  });

  test("a reading from a sampler without identities books none (as before)", () => {
    expect(
      admittedSinceReading(reading({ workReserves: null }), [marker({})]),
    ).toEqual([]);
  });

  test("a slot the reading counted without charging its marker is not counted twice", () => {
    // The sampler counted 1 held slot but listed no marker for it (taken
    // between its marker listing and its slot count): that slot is an
    // unrecorded one. Ops measured 10 GB, so the rest term is the measured
    // use, not a quantum — nothing would cancel a second count of the slot.
    const r = reading({
      otherBytes: 33.72 * GB, // allowed 30 GB
      opsBytes: 10 * GB,
      heldUnits: 1,
      workReserves: { build: 8.1 * GB },
    });
    const w = fleetWindow(r, BOX, admittedSinceReading(r, [marker({})]));
    // 30 − 10 − 8.1 = 11.9 GB → 3 more; the held slot once: 1 + 3.
    expect(w.slots).toBe(4);
  });

  test("2026-11-27 02:34: the second build off one reading waits", () => {
    // One build measured (5 GB, reserved 8.1: 3.1 GB of room booked), and
    // 7.5 GB left beside it: two more quanta, as the 02:34:08 reading read.
    const r = reading({
      otherBytes: 48.12 * GB,
      opsBytes: 5 * GB,
      heldUnits: 1,
      holders: [
        {
          pid: 1,
          since: 1,
          work: "build",
          units: 1,
          bytes: 5 * GB,
          reserveBytes: 8.1 * GB,
          reserveBasis: "measured",
        },
      ],
      workReserves: { build: 8.1 * GB },
    });
    // Before anyone else: room for 2 more slots.
    expect(fleetWindow(r, BOX).slots).toBe(3);
    // The first 1-slot build is admitted (02:34:21). It used to cost the
    // window its slot alone, leaving a third for the next build (02:34:33).
    // Booked its 8.1 GB, it overdraws the 7.5 GB left: the window (1) is
    // below the 2 slots held, so no slot is free for the next build.
    const w = fleetWindow(
      r,
      BOX,
      admittedSinceReading(r, [marker({ pid: 2, since: 2 })]),
    );
    expect(w.admittedBytes).toBe(8.1 * GB);
    expect(w.slots).toBe(1);
  });
});

describe("the file cache counts as room only while the compressor is calm", () => {
  // The 2026-11-27 02:34:08 reading the builds were admitted off: one build
  // measured at 5 GB (reserved 8.1), 7.5 GB left beside it once the file
  // cache counts — but 0.15 GB free and the compressor at 12k
  // decompressions/s (the episode began 40 s later).
  const nov27 = reading({
    otherBytes: 48.12 * GB,
    opsBytes: 5 * GB,
    heldUnits: 1,
    holders: [
      {
        pid: 1,
        since: 1,
        work: "build",
        units: 1,
        bytes: 5 * GB,
        reserveBytes: 8.1 * GB,
        reserveBasis: "measured",
      },
    ],
    workReserves: { build: 8.1 * GB },
    freeBytes: 0.15 * GB,
    pageInsPerSec: 12_000,
  });

  test("2026-11-27 02:34: paging, so no slot beyond the one held (was 2 more)", () => {
    const calmModel = fleetWindow({ ...nov27, pageInsPerSec: null }, BOX);
    expect(calmModel.slots).toBe(3);
    const w = fleetWindow(nov27, BOX);
    expect(w.paging).toBe(true);
    // 0.15 GB free + the 5 GB the build holds = 5.15 GB, against 8.1 charged.
    expect(w.allowedBytes).toBeCloseTo(5.15 * GB, -6);
    expect(w.slots).toBe(1);
    expect(laneCapacity(w.slots, "background", BOX)).toBe(0);
  });

  test("2026-12-05 16:20, a calm box: unchanged (window 8)", () => {
    // Main's live reading: 29.2 GB left, nothing held, 9.0 GB free, 47
    // decompressions/s.
    const calm = reading({
      wiredBytes: 4.81 * GB,
      otherBytes: 34.71 * GB,
      freeBytes: 9.0 * GB,
      pageInsPerSec: 47,
    });
    const w = fleetWindow(calm, BOX);
    expect(w.paging).toBe(false);
    expect(w.slots).toBe(8);
    expect(w.slots).toBe(
      fleetWindow({ ...calm, pageInsPerSec: null }, BOX).slots,
    );
  });

  test("the threshold is inclusive, and plenty free still admits while paging", () => {
    const w = fleetWindow(
      reading({ freeBytes: 20 * GB, pageInsPerSec: 10_000 }),
      BOX,
    );
    expect(w.paging).toBe(true);
    expect(w.allowedBytes).toBe(20 * GB);
    expect(w.slots).toBe(5);
  });

  test("an unknown rate (first reading, no counter, older sampler) counts the cache", () => {
    const w = fleetWindow(reading({ freeBytes: 0.1 * GB }), BOX);
    expect(w.paging).toBe(false);
    expect(w.allowedBytes).toBeCloseTo(43.72 * GB, -6);
  });
});

describe("fleetCharge", () => {
  test("no holder markers: exactly the old max(held × quantum, measured)", () => {
    const r = reading({ heldUnits: 6, opsBytes: 2 * GB });
    expect(fleetCharge(r).bytes).toBe(6 * PER_UNIT_BYTES);
    expect(
      fleetCharge(reading({ heldUnits: 2, opsBytes: 13 * GB })).bytes,
    ).toBe(13 * GB);
  });

  test("unmeasured work keeps the whole quantum per slot", () => {
    // The 2026-11-13 queued build: 6 slots, 2.0 GB measured, nothing recorded.
    const r = reading({
      heldUnits: 6,
      opsBytes: 2 * GB,
      holders: [
        holder({ units: 5, bytes: 1.5 * GB, reserveBytes: 5 * PER_UNIT_BYTES }),
        holder({ work: "test", units: 1, bytes: 0.5 * GB }),
      ],
    });
    expect(fleetCharge(r).bytes).toBeCloseTo(6 * PER_UNIT_BYTES);
  });

  test("measured reservations book every holder's use plus one peak", () => {
    const r = reading({
      otherBytes: 40 * GB,
      heldUnits: 6,
      opsBytes: 2 * GB,
      holders: [
        holder({
          units: 5,
          bytes: 1.5 * GB,
          reserveBytes: 5 * GB,
          reserveBasis: "measured",
        }),
        holder({
          work: "test",
          units: 1,
          bytes: 0.5 * GB,
          reserveBytes: 2 * GB,
          reserveBasis: "measured",
        }),
      ],
    });
    const c = fleetCharge(r);
    // 2.0 GB used, plus the build's 3.5 GB to its peak (the test's 1.5 is not booked).
    expect(c.bytes).toBeCloseTo(5.5 * GB);
    expect(c.peakRoomBytes).toBeCloseTo(3.5 * GB);
    expect(c.peakRoomWork).toBe("build");
    // 68.72 − 5 − 40 = 23.72 left, 5.5 charged → 5 more quanta beside the 6 held: B caps at 9.
    expect(fleetWindow(r, BOX).slots).toBe(9);
    // The same reading charged a quantum per slot leaves 23.72 − 21.6: no slot more.
    expect(fleetWindow({ ...r, holders: [] }, BOX).slots).toBe(6);
  });

  test("a holder grown past its reservation is charged its measurement", () => {
    const r = reading({
      heldUnits: 2,
      opsBytes: 9 * GB,
      holders: [
        holder({
          units: 2,
          bytes: 8 * GB,
          reserveBytes: 3 * GB,
          reserveBasis: "measured",
        }),
      ],
    });
    // 8 for the holder, plus 1 GB of ops outside it (a script, a waiter).
    expect(fleetCharge(r).bytes).toBeCloseTo(9 * GB);
  });

  test("never below what the ops measure", () => {
    const r = reading({
      heldUnits: 1,
      opsBytes: 6 * GB,
      holders: [
        holder({
          bytes: 1 * GB,
          reserveBytes: 0.5 * GB,
          reserveBasis: "measured",
        }),
      ],
    });
    expect(fleetCharge(r).bytes).toBeGreaterThanOrEqual(6 * GB);
  });

  test("holders far below their peaks book one peak, not each", () => {
    const build = (bytes: number): HolderReading =>
      holder({ bytes, reserveBytes: 7.9 * GB, reserveBasis: "measured" });
    const r = reading({
      heldUnits: 3,
      opsBytes: 6 * GB,
      holders: [build(3 * GB), build(0.7 * GB), build(2.3 * GB)],
    });
    const c = fleetCharge(r);
    // The just-started build (0.7 GB) has the most room to its peak: 7.2 GB.
    expect(c.peakRoomBytes).toBeCloseTo(7.2 * GB);
    expect(c.bytes).toBeCloseTo(6 * GB + 7.2 * GB);
  });

  test("a holder past its reservation leaves the room to the next one", () => {
    const r = reading({
      heldUnits: 2,
      opsBytes: 10 * GB,
      holders: [
        holder({
          bytes: 9 * GB,
          reserveBytes: 7.9 * GB,
          reserveBasis: "measured",
        }),
        holder({
          work: "test",
          bytes: 1 * GB,
          reserveBytes: 2.9 * GB,
          reserveBasis: "measured",
        }),
      ],
    });
    const c = fleetCharge(r);
    expect(c.peakRoomWork).toBe("test");
    expect(c.bytes).toBeCloseTo(10 * GB + 1.9 * GB);
  });

  test("a holder with no record keeps its whole reservation beside the one peak", () => {
    const r = reading({
      heldUnits: 2,
      opsBytes: 2 * GB,
      holders: [
        holder({ work: "job", bytes: 0.5 * GB }), // unmeasured: one quantum
        holder({
          bytes: 1.5 * GB,
          reserveBytes: 7.9 * GB,
          reserveBasis: "measured",
        }),
      ],
    });
    const c = fleetCharge(r);
    expect(c.peakRoomWork).toBe("build");
    expect(c.bytes).toBeCloseTo(PER_UNIT_BYTES + 7.9 * GB);
  });

  // 2026-12-01 20:40 local (fleet-memory.json): agent ops waited up to 2h50m
  // on a 3-slot window while ~24 GB was available.
  test("2026-12-01 — push, build, two tests at 3.2 GB used: window 3 → 6", () => {
    const m = (
      work: HolderReading["work"],
      bytes: number,
      reserveBytes: number,
    ): HolderReading =>
      holder({ work, bytes, reserveBytes, reserveBasis: "measured" });
    const r = reading({
      wiredBytes: 4.37 * GB,
      otherBytes: 40.41 * GB,
      opsBytes: 9.4 * GB,
      heldUnits: 4,
      holders: [
        m("push", 0.2 * GB, 5.57 * GB),
        m("build", 1.33 * GB, 7.92 * GB),
        m("test", 0.15 * GB, 2.86 * GB),
        m("test", 1.56 * GB, 2.86 * GB),
      ],
    });
    const w = fleetWindow(r, BOX);
    expect(w.peakRoomWork).toBe("build");
    expect(w.chargedBytes).toBeCloseTo(9.4 * GB + 6.59 * GB);
    expect(w.chargedBytes).toBeGreaterThanOrEqual(r.opsBytes);
    expect(w.slots).toBe(6);
  });

  test("slots held without a marker (an older CLI) are charged a quantum each", () => {
    const r = reading({
      heldUnits: 3,
      opsBytes: 2 * GB,
      holders: [
        holder({
          bytes: 1 * GB,
          reserveBytes: 1 * GB,
          reserveBasis: "measured",
        }),
      ],
    });
    const c = fleetCharge(r);
    expect(c.unrecordedUnits).toBe(2);
    expect(c.bytes).toBeCloseTo(1 * GB + 2 * PER_UNIT_BYTES);
  });
});

describe("holderReserve", () => {
  test("too few records: the whole quantum per unit", () => {
    expect(holderReserve(3, [1 * GB, 2 * GB])).toEqual({
      bytes: 3 * PER_UNIT_BYTES,
      basis: "unmeasured",
      samples: 0,
    });
  });

  test("10–19 records: the second largest peak recorded", () => {
    const peaks = [3, 1, 2, 1, 1, 1, 1, 1, 1, 1, 1].map((g) => g * GB);
    expect(holderReserve(1, peaks).bytes).toBe(2 * GB);
  });

  test("a work that changes shape lifts its reservation once two latest holders show it", () => {
    // 40 light holders, then two heavy: the p95 is still light, the recent floor is not.
    const peaks = [...Array.from({ length: 40 }, () => 1 * GB), 6 * GB, 7 * GB];
    expect(holderReserve(1, peaks).bytes).toBe(6 * GB);
  });

  test("one heavy holder among the latest five does not lift it alone", () => {
    const peaks = [...Array.from({ length: 40 }, () => 1 * GB), 6 * GB, 1 * GB];
    expect(holderReserve(1, peaks).bytes).toBe(1 * GB);
  });

  test("40+ records: the 95th percentile, not capped by the top two", () => {
    // 36 at 1 GB, then 2, 3, 4 GB, then two far above; newest light.
    const peaks = [
      ...Array.from({ length: 36 }, () => 1 * GB),
      2 * GB,
      3 * GB,
      4 * GB,
      30 * GB,
      40 * GB,
      ...Array.from({ length: 5 }, () => 1 * GB),
    ];
    // n = 46: rank ⌈0.95·46⌉−1 = 43 of the sorted peaks → 4 GB (the cap, rank 44, is 30 GB).
    expect(holderReserve(1, peaks).bytes).toBe(4 * GB);
  });

  test("exactly 10 records: measured, the second largest", () => {
    const peaks = [...Array.from({ length: 9 }, () => 1 * GB), 9 * GB];
    expect(holderReserve(1, peaks)).toEqual({
      bytes: 1 * GB,
      basis: "measured",
      samples: 10,
    });
  });

  test("one outlier never sets the reservation (2026-11-23: a 55 GB hand-run suite)", () => {
    // The real shape: hundreds of light tests, a few real full-suite runs
    // (~20 GB) days ago, and one 55 GB experiment among the latest five.
    const light = Array.from({ length: 200 }, () => 0.5 * GB);
    const peaks = [
      ...light,
      20 * GB,
      22 * GB,
      ...light,
      1 * GB,
      0.4 * GB,
      55 * GB,
      1 * GB,
    ];
    expect(holderReserve(1, peaks).bytes).toBe(1 * GB);
    // Alone among few records, it is not the reservation either.
    const few = [...Array.from({ length: 10 }, () => 1 * GB), 55 * GB];
    expect(holderReserve(1, few).bytes).toBe(1 * GB);
  });

  test("enough records: their 95th percentile, whatever the units", () => {
    // Newest are the smallest, so the quantile decides, not the recent max.
    const peaks = Array.from({ length: 20 }, (_, i) => (20 - i) * GB);
    const r = holderReserve(1, peaks);
    expect(r.basis).toBe("measured");
    expect(r.bytes).toBe(19 * GB);
    expect(holderReserve(6, peaks).bytes).toBe(19 * GB);
  });

  test("only the window's records count", () => {
    const now = Date.parse("2026-11-13T12:00:00Z");
    const rec = (daysAgo: number, peakBytes: number) => ({
      t: new Date(now - daysAgo * 86_400_000).toISOString(),
      work: "test" as const,
      units: 1,
      lane: "background" as const,
      peakBytes,
      samples: 2,
      seenMs: 30_000,
    });
    const byWork = peaksByWork([rec(1, 1 * GB), rec(20, 9 * GB)], now);
    expect(byWork.get("test")).toEqual([1 * GB]);
  });

  // A holder that states its own weight is reserved it, whatever units it was
  // granted (an elastic share that came back short) and whatever its work's
  // other holders used.
  test("a share whose holder states its weight is reserved that weight", () => {
    const others = Array.from({ length: 12 }, () => 13 * GB);
    expect(shareReserve({ units: 1, weightBytes: 9 * GB }, others)).toEqual({
      bytes: 9 * GB,
      basis: "measured",
      samples: 1,
    });
    expect(shareReserve({ units: 2 }, [])).toMatchObject({
      bytes: 2 * PER_UNIT_BYTES,
      basis: "unmeasured",
    });
  });
});

describe("laneCapacity", () => {
  test("interactive gets the window, background its share below the reserved floor", () => {
    expect(laneCapacity(9, "interactive", BOX)).toBe(9);
    expect(laneCapacity(9, "background", BOX)).toBe(6);
    expect(laneCapacity(3, "background", BOX)).toBe(2);
    expect(laneCapacity(2, "background", BOX)).toBe(1);
  });

  // A human-blocked op (main's recovery build) never queues behind an agent
  // build when memory has room for one op: that one is the interactive lane's.
  test("a one-slot window is the interactive lane's alone", () => {
    expect(laneCapacity(1, "interactive", BOX)).toBe(1);
    expect(laneCapacity(1, "background", BOX)).toBe(0);
  });

  test("every window keeps at least one slot background cannot take", () => {
    for (let w = 1; w <= 9; w++)
      expect(laneCapacity(w, "background", BOX)).toBeLessThan(
        laneCapacity(w, "interactive", BOX),
      );
  });

  test("a host whose whole pool is one slot shares it: nothing to partition", () => {
    const small: HostFacts = { cpus: 2, ramBytes: 8e9 };
    expect(laneCapacity(1, "background", small)).toBe(1);
  });

  // The Macs people install on. RAM in binary GB (what `os.totalmem()` reads);
  // B = floor(RAM / 2 / 3.6 GB): 8 GB → 1, 16 GB → 2, 24 GB → 3.
  const GIB = 2 ** 30;
  const mac = (gb: number, cpus: number): HostFacts => ({
    cpus,
    ramBytes: gb * GIB,
  });

  test("a 16 GB Mac: background shares the one-slot window it lives in", () => {
    // 2026-11-16 audit: B = 2, and macOS + a browser + an editor + equin leave
    // under two quanta for the fleet, so the measured window sits at 1. Kept
    // off it, background (every agent build, check, test and job install)
    // waited for ever.
    const host = mac(16, 10);
    expect(cpuBudget(host).B).toBe(2);
    expect(cpuBudget(host).backgroundSharesLastSlot).toBe(true);
    // The measured window a busy 16 GB desktop gives: 17.18 − 2.5 wired − 11
    // other = 3.68 GB left → one quantum.
    const busy = fleetWindow(
      {
        sampledAt: 0,
        sleep: null,
        ramBytes: host.ramBytes,
        wiredBytes: 2.5 * GB,
        otherBytes: 11 * GB,
        opsBytes: 0,
        heldUnits: 0,
        holders: [],
        workReserves: {},
        freeBytes: null,
        pageInsPerSec: null,
      },
      host,
    );
    expect(busy.slots).toBe(1);
    expect(laneCapacity(busy.slots, "background", host)).toBe(1);
    expect(laneCapacity(busy.slots, "interactive", host)).toBe(1);
    // A wider window still keeps the reserved floor: background one, interactive both.
    expect(laneCapacity(2, "background", host)).toBe(1);
    expect(laneCapacity(2, "interactive", host)).toBe(2);
    // The unmeasured floor already gave background its slot.
    expect(laneCapacity(unmeasuredWindow(host), "background", host)).toBe(1);
  });

  test("an 8 GB Mac: one slot, shared", () => {
    const host = mac(8, 8);
    expect(cpuBudget(host).B).toBe(1);
    expect(cpuBudget(host).backgroundSharesLastSlot).toBe(true);
    expect(laneCapacity(1, "background", host)).toBe(1);
  });

  test("a 24 GB Mac: a one-slot window stays the interactive lane's", () => {
    // B = 3: its background window is two slots, and ordinary use leaves the
    // measured window at 2+ — a one-slot window there is real memory pressure.
    const host = mac(24, 12);
    expect(cpuBudget(host).B).toBe(3);
    expect(cpuBudget(host).backgroundSharesLastSlot).toBe(false);
    expect(laneCapacity(1, "background", host)).toBe(0);
    expect(laneCapacity(2, "background", host)).toBe(1);
    expect(laneCapacity(3, "background", host)).toBe(2);
  });
});

describe("grantPriority", () => {
  const GIB = 2 ** 30;
  const mac16: HostFacts = { cpus: 10, ramBytes: 16 * GIB };
  const mac24: HostFacts = { cpus: 12, ramBytes: 24 * GIB };

  test("background on a host that shares the last slot is low: interactive goes first", () => {
    expect(grantPriority("background", "normal", mac16)).toBe("low");
    expect(grantPriority("background", "low", mac16)).toBe("low");
    expect(grantPriority("interactive", "normal", mac16)).toBe("normal");
  });

  test("elsewhere the caller's own priority stands", () => {
    for (const host of [mac24, BOX]) {
      expect(grantPriority("background", "normal", host)).toBe("normal");
      expect(grantPriority("background", "low", host)).toBe("low");
      expect(grantPriority("interactive", "normal", host)).toBe("normal");
    }
  });
});

describe("fleetAdmission", () => {
  const wall = (wallMs: number): AdmissionNow => clockStamp(wallMs, null);

  test("a reading inside its lease is measured, and says how much lease is left", () => {
    const a = fleetAdmission(reading({ sampledAt: 1_000 }), wall(31_000), BOX);
    expect(a.kind).toBe("measured");
    if (a.kind !== "measured") return;
    expect(a.window.slots).toBe(9);
    expect(a.leaseLeftMs).toBe(FLEET_MEMORY_LEASE_MS - 30_000);
  });

  // Not the static ceiling: B alone is what let the host swap.
  test("no reading, or one past its lease: the two-slot floor, not B", () => {
    expect(fleetAdmission(null, wall(0), BOX)).toEqual({
      kind: "unmeasured",
      cause: "absent",
      ageMs: null,
      sampledAt: null,
      slots: 2,
    });
    const stale = fleetAdmission(
      reading({ sampledAt: 0 }),
      wall(FLEET_MEMORY_LEASE_MS + 1),
      BOX,
    );
    expect(stale).toEqual({
      kind: "unmeasured",
      cause: "stale",
      ageMs: FLEET_MEMORY_LEASE_MS + 1,
      sampledAt: 0,
      slots: 2,
    });
  });

  // report-1794949494-gejwlo, 2026-11-20: a lid-shut Mac dark-woke every ~15
  // min and main's deploy build acquired its grant within ~1 s of each wake.
  // Each kept occurrence: the reading's wall age, and the nap just before
  // (its `afterWake.sleptMs`). On the wall clock every one tripped the lease.
  const NIGHT = [
    { wallAgeMs: 1_035_025, sleptMs: 1_015_120 },
    { wallAgeMs: 964_000, sleptMs: 943_712 },
    { wallAgeMs: 653_000, sleptMs: 633_210 },
    { wallAgeMs: 1_022_000, sleptMs: 974_826 },
    { wallAgeMs: 786_000, sleptMs: 768_812 },
    { wallAgeMs: 915_000, sleptMs: 897_440 },
    { wallAgeMs: 915_000, sleptMs: 897_848 },
  ];
  const BOOT = "boot-a";
  const sampledAt = 1_795_000_000_000;
  const asleepAtSample = 50_000_000;

  test("a nap ages no reading: every occurrence of the night is measured on awake time", () => {
    for (const o of NIGHT) {
      const r = reading({
        sampledAt,
        sleep: { boot: BOOT, asleepMs: asleepAtSample },
      });
      const now: AdmissionNow = clockStamp(sampledAt + o.wallAgeMs, {
        boot: BOOT,
        asleepMs: asleepAtSample + o.sleptMs,
      });
      expect(fleetAdmission(r, wall(now.wallMs), BOX).kind).toBe("unmeasured");
      const a = fleetAdmission(r, now, BOX);
      expect(a.kind).toBe("measured");
      if (a.kind !== "measured") continue;
      expect(a.leaseLeftMs).toBe(
        FLEET_MEMORY_LEASE_MS - (o.wallAgeMs - o.sleptMs),
      );
    }
  });

  test("a sampler dead while the machine is awake still turns stale on the lease", () => {
    const r = reading({
      sampledAt,
      sleep: { boot: BOOT, asleepMs: asleepAtSample },
    });
    // 15 min of wall time, of which a 10 min nap: 5 min awake with no reading.
    const a = fleetAdmission(
      r,
      clockStamp(sampledAt + 900_000, {
        boot: BOOT,
        asleepMs: asleepAtSample + 600_000,
      }),
      BOX,
    );
    expect(a).toMatchObject({
      kind: "unmeasured",
      cause: "stale",
      ageMs: 300_000,
    });
    // And with no nap at all, exactly as on the wall clock.
    expect(
      fleetAdmission(
        r,
        clockStamp(sampledAt + FLEET_MEMORY_LEASE_MS + 1, {
          boot: BOOT,
          asleepMs: asleepAtSample,
        }),
        BOX,
      ).kind,
    ).toBe("unmeasured");
  });

  test("a sleep clock that cannot be compared credits no sleep: the wall clock judges", () => {
    const now = (sleep: AdmissionNow["sleep"]): AdmissionNow =>
      clockStamp(sampledAt + 900_000, sleep);
    const stamped = reading({
      sampledAt,
      sleep: { boot: BOOT, asleepMs: asleepAtSample },
    });
    // Another boot: its sleep clock restarted.
    expect(
      fleetAdmission(
        stamped,
        now({ boot: "boot-b", asleepMs: asleepAtSample + 899_000 }),
        BOX,
      ).kind,
    ).toBe("unmeasured");
    // This side cannot read the clock (off macOS).
    expect(fleetAdmission(stamped, now(null), BOX).kind).toBe("unmeasured");
    // A reading from a sampler that predates the stamp.
    expect(
      fleetAdmission(
        reading({ sampledAt }),
        now({ boot: BOOT, asleepMs: asleepAtSample + 899_000 }),
        BOX,
      ).kind,
    ).toBe("unmeasured");
  });

  test("the floor keeps one background slot and one reserved interactive slot", () => {
    const w = unmeasuredWindow(BOX);
    expect(laneCapacity(w, "background", BOX)).toBe(1);
    expect(laneCapacity(w, "interactive", BOX)).toBe(2);
    // A host whose whole fleet is one slot cannot split it.
    expect(unmeasuredWindow({ cpus: 2, ramBytes: 8e9 })).toBe(1);
  });
});
