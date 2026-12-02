import { describe, expect, it } from "bun:test";
import type { OwnerSample } from "@plugins/debug/plugins/sentinel/plugins/machine-usage/core";
import type { TabMemorySample } from "../../core";
import { detectClimbs, steepestRise } from "./detect";
import { pagesFrom } from "./reduce";

const MIN = 60_000;
const HOUR = 60 * MIN;
const NOW = 100 * HOUR;
const BARS = { highFloorMb: 3000, climbFloorMb: 2500, climbRiseMb: 1000 };
const RENDERER = "Google Chrome Helper (Aperitif Renderer)";

/** One owner sample per 30 s over `hours` up to NOW, the renderer at mb(t). */
function owners(
  hours: number,
  mb: (t: number) => number,
  pid = 42,
  name = RENDERER,
): OwnerSample[] {
  const out: OwnerSample[] = [];
  for (let t = NOW - hours * HOUR; t <= NOW; t += 30_000)
    out.push({
      sampledAt: t,
      cores: 8,
      owners: [],
      top: [{ bucket: "chrome", name, pid, memMb: mb(t) }],
    });
  return out;
}

/** GC sawtooth: rises `amp` MB over 10 min, then drops back. */
const saw = (t: number, amp: number): number =>
  ((t % (10 * MIN)) / (10 * MIN)) * amp;

function sample(over: Partial<TabMemorySample>): TabMemorySample {
  return {
    sampledAt: 0,
    tabId: "tab-a",
    pageStartedAt: 1,
    host: "equin.localhost:9000",
    route: "/agents",
    focusedAppId: "agents",
    visible: true,
    jsHeapUsedMb: 100,
    jsHeapTotalMb: 200,
    domNodes: 1000,
    canvases: 0,
    canvasMb: 0,
    imagesMb: 0,
    iframes: 0,
    media: 0,
    inAppTabs: [],
    ...over,
  };
}

/** A page sampling every 5 min over the last `hours`, its heap at heap(t). */
function page(
  hours: number,
  over: (t: number) => Partial<TabMemorySample>,
  tabId = "tab-a",
): TabMemorySample[] {
  const out: TabMemorySample[] = [];
  for (let t = NOW - hours * HOUR; t <= NOW; t += 5 * MIN)
    out.push(sample({ sampledAt: t, tabId, ...over(t) }));
  return out;
}

describe("detectClimbs", () => {
  it("stays silent on a normal level with a wide GC sawtooth", () => {
    const climbs = detectClimbs(
      owners(6, (t) => 1200 + saw(t, 1500)),
      [],
      NOW,
      BARS,
    );
    expect(climbs).toEqual([]);
  });

  it("stays silent on a climb that has not reached the bar yet", () => {
    // 600 → 2000 MB over 3 h: rising, but the floor is under 2.5 GB.
    const climbs = detectClimbs(
      owners(3, (t) => 600 + ((t - (NOW - 3 * HOUR)) / HOUR) * 470),
      [],
      NOW,
      BARS,
    );
    expect(climbs).toEqual([]);
  });

  it("names a climbing renderer through its sawtooth, with its rate", () => {
    // The 2026-11-10 shape: ~1.4 GB/h from 1 GB, ±600 MB sawtooth on top.
    const start = NOW - 3 * HOUR;
    const climbs = detectClimbs(
      owners(3, (t) => 1000 + ((t - start) / HOUR) * 1400 + saw(t, 600)),
      [],
      NOW,
      BARS,
    );
    expect(climbs).toHaveLength(1);
    const c = climbs[0]!;
    expect(c.pid).toBe(42);
    expect(c.trigger).toBe("climbing");
    expect(c.floorNowMb).toBeGreaterThan(4000);
    expect(c.riseMb!).toBeGreaterThan(3000);
    expect(c.riseMbPerHour!).toBeGreaterThan(1000);
    expect(c.growth).toBe("unattributed");
    expect(c.curve.length).toBeGreaterThan(5);
  });

  it("names a renderer sitting high without climbing", () => {
    const climbs = detectClimbs(
      owners(6, () => 3300),
      [],
      NOW,
      BARS,
    );
    expect(climbs.map((c) => c.trigger)).toEqual(["high"]);
    expect(climbs[0]!.riseMb).toBe(0);
  });

  it("ignores the user's Chrome's other processes and the agent browser", () => {
    const big = (t: number) => 5000 + t * 0;
    const climbs = detectClimbs(
      [
        ...owners(3, big, 1, "Google Chrome Helper (GPU)"),
        ...owners(3, big, 2, "Google Chrome"),
      ],
      [],
      NOW,
      BARS,
    );
    expect(climbs).toEqual([]);
  });

  it("joins the pages by time and says the JS heap grew", () => {
    const start = NOW - 3 * HOUR;
    const pages = pagesFrom([
      {
        worktree: "main",
        samples: [
          // The leaking page: its heap climbs with the renderer.
          ...page(3, (t) => ({
            jsHeapUsedMb: 200 + ((t - start) / HOUR) * 900,
            route: "/sonata",
            focusedAppId: "sonata",
            inAppTabs: [
              { set: "page", appId: "sonata", path: "/sonata", focused: true },
            ],
          })),
          // A quiet page in the same window.
          ...page(3, () => ({ jsHeapUsedMb: 150 }), "tab-b"),
          // A page closed long before the window: not a candidate.
          sample({ sampledAt: NOW - 8 * HOUR, tabId: "tab-c" }),
        ],
      },
    ]);
    const climbs = detectClimbs(
      owners(3, (t) => 1000 + ((t - start) / HOUR) * 1200),
      pages,
      NOW,
      BARS,
    );
    const c = climbs[0]!;
    expect(c.growth).toBe("js-heap");
    expect(c.pages.map((p) => p.route)).toEqual(["/sonata", "/agents"]);
    expect(c.pages[0]!.alive).toBe(true);
    expect(c.pages[0]!.inAppTabs[0]!.appId).toBe("sonata");
  });

  it("calls it native when the pages' own figures stay flat", () => {
    const start = NOW - 3 * HOUR;
    const pages = pagesFrom([
      { worktree: "main", samples: page(3, () => ({})) },
    ]);
    const climbs = detectClimbs(
      owners(3, (t) => 1000 + ((t - start) / HOUR) * 1200),
      pages,
      NOW,
      BARS,
    );
    expect(climbs[0]!.growth).toBe("native");
  });

  it("says canvas / images when they grew", () => {
    const start = NOW - 3 * HOUR;
    const pages = pagesFrom([
      {
        worktree: "main",
        samples: page(3, (t) => ({
          canvasMb: ((t - start) / HOUR) * 500,
        })),
      },
    ]);
    const climbs = detectClimbs(
      owners(3, (t) => 1000 + ((t - start) / HOUR) * 1200),
      pages,
      NOW,
      BARS,
    );
    expect(climbs[0]!.growth).toBe("canvas-images");
  });

  it("bounds a renderer named only at its peaks by the sample's smallest named process", () => {
    // Swings 1200 → 3400 MB; named only above 3000 MB (it falls out of the top
    // list below that, where the smallest named process is 2000 MB).
    const swing = (t: number) => 1200 + saw(t, 2200);
    const samples = owners(3, swing).map((s) => {
      const r = s.top[0]!;
      const others = Array.from({ length: 6 }, (_, i) => ({
        bucket: "agent-ops" as const,
        name: `bun ${i}`,
        pid: 1000 + i,
        memMb: 2000 + i * 500,
      }));
      return {
        ...s,
        top: r.memMb >= 3000 ? [r, ...others.slice(1)] : others,
      };
    });
    expect(detectClimbs(samples, [], NOW, BARS)).toEqual([]);
  });

  it("classifies over every page before listing six, the explaining one first", () => {
    const start = NOW - 3 * HOUR;
    const samples: TabMemorySample[] = [];
    // Eight open pages whose JS heap grew a little (more than the DOM page's 0).
    for (let i = 0; i < 8; i++)
      samples.push(
        ...page(
          3,
          (t) => ({ jsHeapUsedMb: 100 + ((t - start) / HOUR) * 10 }),
          `quiet-${i}`,
        ),
      );
    // The leak: DOM nodes 2,000 → 40,000, heap flat.
    samples.push(
      ...page(
        3,
        (t) => ({
          route: "/logs",
          domNodes: Math.round(2000 + ((t - start) / (3 * HOUR)) * 38_000),
        }),
        "leaky",
      ),
    );
    const climbs = detectClimbs(
      owners(3, (t) => 1000 + ((t - start) / HOUR) * 1200),
      pagesFrom([{ worktree: "main", samples }]),
      NOW,
      BARS,
    );
    const c = climbs[0]!;
    expect(c.growth).toBe("dom");
    expect(c.pages).toHaveLength(6);
    expect(c.pages[0]!.route).toBe("/logs");
  });

  it("judges a high renderer's growth only on open pages", () => {
    const pages = pagesFrom([
      {
        worktree: "main",
        samples: [
          // Closed 2 h ago with a big heap.
          ...page(1, () => ({ jsHeapUsedMb: 2000 }), "closed").map((s) => ({
            ...s,
            sampledAt: s.sampledAt - 2 * HOUR,
          })),
          ...page(6, () => ({}), "open"),
        ],
      },
    ]);
    const climbs = detectClimbs(
      owners(6, () => 3300),
      pages,
      NOW,
      BARS,
    );
    expect(climbs[0]!.trigger).toBe("high");
    expect(climbs[0]!.growth).toBe("native");
  });

  it("names only pages that can live in the renderer, the one that opened a route at its rise first", () => {
    // The 2026-12-01 shape (report-1796145000-rqmo8a): a renderer born an
    // hour ago sits at ~900 MB, then jumps to 3.5 GB.
    const born = NOW - HOUR;
    const jump = NOW - 45 * MIN;
    const samples = owners(1, (t) => (t < jump ? 900 : 3500)).map((o) => ({
      ...o,
      top: o.top.map((p) => ({ ...p, startedAt: born })),
    }));
    // Six old tabs, each reloaded long before the renderer started, quietly
    // sampling every 5 minutes through the window.
    const old: TabMemorySample[] = [];
    for (let i = 0; i < 6; i++)
      old.push(
        ...page(
          3,
          () => ({ pageStartedAt: NOW - 4 * HOUR, route: `/mail/${i}` }),
          `old-${i}`,
        ),
      );
    // The new tab, loaded as the renderer started: its samples caught
    // /agents/tasks, while it opened /sonata a minute before the jump.
    const visited = [
      { t: born + 10_000, route: "/agents/tasks" },
      { t: jump - MIN, route: "/sonata" },
      { t: jump + 3 * MIN, route: "/agents/tasks" },
    ];
    const fresh: TabMemorySample[] = [];
    for (let t = born + MIN; t <= NOW; t += 5 * MIN)
      fresh.push(
        sample({
          sampledAt: t,
          tabId: "fresh",
          pageStartedAt: born + 10_000,
          route: "/agents/tasks",
          // Each sample carries the visits since the one before — and, as
          // after a post that failed once the server had logged it, the
          // ones before that again: listed once each all the same.
          visits: visited.filter((v) => v.t <= t && v.t > t - 10 * MIN),
        }),
      );
    const climbs = detectClimbs(
      samples,
      pagesFrom([{ worktree: "main", samples: [...old, ...fresh] }]),
      NOW,
      BARS,
    );
    const c = climbs[0]!;
    expect(c.trigger).toBe("climbing");
    expect(c.rendererStartedAt).toBe(born);
    expect(c.excludedPages).toBe(6);
    expect(c.pages.map((p) => p.pageId)).toEqual([
      `main:fresh:${born + 10_000}`,
    ]);
    expect(c.steepestRise).toMatchObject({ fromMb: 900, toMb: 3500 });
    const p = c.pages[0]!;
    expect(p.atRise).toBe(true);
    expect(p.visits!.map((v) => v.route)).toEqual([
      "/agents/tasks",
      "/sonata",
      "/agents/tasks",
    ]);
  });

  it("keeps every page a candidate when the renderer's start is not recorded", () => {
    const pages = pagesFrom([
      {
        worktree: "main",
        samples: page(6, () => ({ pageStartedAt: NOW - 7 * HOUR })),
      },
    ]);
    const c = detectClimbs(
      owners(6, () => 3300),
      pages,
      NOW,
      BARS,
    )[0]!;
    expect(c.rendererStartedAt).toBeNull();
    expect(c.excludedPages).toBe(0);
    expect(c.pages).toHaveLength(1);
    // A build that does not record visits says so, not "none".
    expect(c.pages[0]!.visits).toBeNull();
  });

  it("drops an earlier process's readings under a reused pid", () => {
    // Pid 42 was a 500 MB renderer until 2.5 h ago; the process under it now
    // (started 2 h ago) has sat at 2,600 MB since: not a climb of 2.1 GB.
    const samples = owners(3, (t) => (t < NOW - 2 * HOUR ? 500 : 2600)).map(
      (o) => ({
        ...o,
        top:
          o.sampledAt < NOW - 2.5 * HOUR
            ? o.top.map((p) => ({ ...p, startedAt: NOW - 9 * HOUR }))
            : o.sampledAt < NOW - 2 * HOUR
              ? []
              : o.top.map((p) => ({ ...p, startedAt: NOW - 2 * HOUR + 1000 })),
      }),
    );
    expect(detectClimbs(samples, [], NOW, BARS)).toEqual([]);
    // The same readings without start times read as one climbing process.
    const unstamped = samples.map((o) => ({
      ...o,
      top: o.top.map(({ startedAt: _, ...p }) => p),
    }));
    expect(detectClimbs(unstamped, [], NOW, BARS)[0]!.trigger).toBe("climbing");
  });
});

describe("steepestRise", () => {
  it("is the largest climb within 5 minutes, not the whole window's", () => {
    const r = [
      { t: 0, mb: 1000 },
      { t: 10 * MIN, mb: 1800 }, // +800 over 10 min: too slow to count whole
      { t: 20 * MIN, mb: 1700 },
      { t: 22 * MIN, mb: 2400 },
      { t: 24 * MIN, mb: 3000 },
      { t: 40 * MIN, mb: 3100 },
    ];
    expect(steepestRise(r, 0, HOUR)).toEqual({
      from: 20 * MIN,
      to: 24 * MIN,
      fromMb: 1700,
      toMb: 3000,
    });
  });

  it("is null when the readings never rise", () => {
    expect(
      steepestRise(
        [
          { t: 0, mb: 3000 },
          { t: MIN, mb: 2000 },
        ],
        0,
        HOUR,
      ),
    ).toBeNull();
  });
});
