// How the island comes in, on THIS checkout's deploy: from the engine's
// creation until every tile in view is drawn as it will stay. Reads the
// engine's User Timing marks — `isle:engine` (created), `isle:world` (the
// world handed over), `isle:scene` (laid out), `isle:view` (each change in how
// many in-view tiles are drawn short of final: a stand-in, another zoom's,
// stale or unfinished) and `isle:ready` (Start enables / the cover lifts) —
// and samples the canvas about every 100 ms (read back from the page, so what
// the title card covers is seen too), each sample saved as
// <out>/<run>-<phase>-<ms>.png. Then the same for coming back to the island
// in the same page (Start pressed, an app opened, Back): the engine
// re-created with `resume`.
//
// Usage:
//   ./equin run plugins/apps/plugins/isle/plugins/world-view/e2e/load-timeline.ts \
//     [--runs 2] [--profile] [--out "$EQUIN_SCRATCH/isle-load"]
//
// --profile: a main-thread CPU profile of each phase (self and inclusive time per function).

import { mkdirSync, writeFileSync } from "node:fs";
import {
  arg,
  flag,
  numArg,
  pathUrl,
  withBrowser,
} from "@plugins/framework/plugins/tooling/plugins/e2e-harness/e2e";
import type { Page } from "playwright";
import type { E2eScript } from "@plugins/framework/plugins/tooling/plugins/e2e-harness/core";

export const e2e = {
  kind: "tool",
  target: "build",
  writes: false,
  run: {
    manual: ["timing"],
    why: "Load-timeline measurement for before/after comparison.",
  },
} satisfies E2eScript;

const runs = numArg("runs", 2);
const out = arg("out", "/tmp/isle-load");
const profile = flag("profile");
const VIEW = { width: 1280, height: 800 };

interface ProfileNode {
  id: number;
  callFrame: { functionName: string; url: string; lineNumber: number };
  children?: number[];
}
interface CpuProfile {
  nodes: ProfileNode[];
  samples?: number[];
  timeDeltas?: number[];
}

/** Self and inclusive main-thread time per function (ms), heaviest first. */
function profileLines(p: CpuProfile): string[] {
  const byId = new Map(p.nodes.map((n) => [n.id, n]));
  const parent = new Map<number, number>();
  for (const n of p.nodes)
    for (const c of n.children ?? []) parent.set(c, n.id);
  const name = (n: ProfileNode) =>
    `${n.callFrame.functionName || "(anonymous)"} ${n.callFrame.url.split("/").pop()?.split("?")[0] ?? ""}:${n.callFrame.lineNumber + 1}`;
  const self = new Map<string, number>();
  const incl = new Map<string, number>();
  let busy = 0;
  const samples = p.samples ?? [];
  const deltas = p.timeDeltas ?? [];
  for (let i = 0; i < samples.length; i++) {
    const d = (deltas[i + 1] ?? 0) / 1000;
    let n = byId.get(samples[i]!);
    if (!n) continue;
    const fn = n.callFrame.functionName;
    if (fn === "(idle)" || fn === "(program)" || fn === "(garbage collector)") {
      if (fn === "(garbage collector)")
        self.set("(gc)", (self.get("(gc)") ?? 0) + d);
      continue;
    }
    busy += d;
    self.set(name(n), (self.get(name(n)) ?? 0) + d);
    const seen = new Set<string>();
    while (n) {
      const k = name(n);
      if (!seen.has(k)) {
        seen.add(k);
        incl.set(k, (incl.get(k) ?? 0) + d);
      }
      const up = parent.get(n.id);
      n = up === undefined ? undefined : byId.get(up);
    }
  }
  const top = (m: Map<string, number>, k: number) =>
    [...m.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, k)
      .map(([n, ms]) => `      ${ms.toFixed(0).padStart(6)} ms  ${n}`);
  return [
    `  main-thread JS ${Math.round(busy)} ms; self:`,
    ...top(self, 25),
    `  inclusive:`,
    ...top(incl, 45),
  ];
}

type RecWindow = Window & {
  __isleLoad?: {
    shots: [number, string][];
    lt: [number, number][];
  };
};

function installSampler(): void {
  const w = window as RecWindow;
  const rec = { shots: [] as [number, string][], lt: [] as [number, number][] };
  w.__isleLoad = rec;
  new PerformanceObserver((list) => {
    for (const e of list.getEntries()) rec.lt.push([e.startTime, e.duration]);
  }).observe({ type: "longtask", buffered: true });
  const small = document.createElement("canvas");
  small.width = 480;
  small.height = 300;
  const g = small.getContext("2d")!;
  let last = 0;
  const tick = (t: number) => {
    requestAnimationFrame(tick);
    const c = document.querySelector<HTMLCanvasElement>(".isle-stage canvas");
    if (!c || t - last < 95 || c.width === 0) return;
    last = t;
    g.clearRect(0, 0, 480, 300);
    g.drawImage(c, 0, 0, 480, 300);
    rec.shots.push([t, small.toDataURL("image/jpeg", 0.7)]);
  };
  requestAnimationFrame(tick);
}

interface Mark {
  name: string;
  t: number;
  detail: {
    short?: number;
    of?: number;
    resume?: boolean;
    [k: string]: unknown;
  } | null;
}

async function readTimeline(page: Page, tag: string): Promise<string[]> {
  const { marks, shots, lt, engineFromNav } = await page.evaluate(() => {
    const rec = (window as RecWindow).__isleLoad!;
    const all = performance
      .getEntriesByType("mark")
      .filter((m) => m.name.startsWith("isle:"))
      .map((m) => ({
        name: m.name,
        t: m.startTime,
        detail: (m as PerformanceMark).detail as Mark["detail"],
      }));
    const t0 = [...all].reverse().find((m) => m.name === "isle:engine")!.t;
    // the inputs this mount's world waited on: marked from the previous engine on
    const prev =
      [...all].reverse().filter((m) => m.name === "isle:engine")[1]?.t ?? 0;
    const shots = rec.shots.filter(([t]) => t >= t0);
    rec.shots = [];
    return {
      marks: all
        .filter((m) => m.t >= t0 || (m.name === "isle:input" && m.t > prev))
        .map((m) => ({ ...m, t: m.t - t0 })),
      engineFromNav: t0,
      shots: shots.map(([t, u]) => [t - t0, u] as [number, string]),
      lt: rec.lt
        .filter(([t]) => t >= t0)
        .map(([t, d]) => [t - t0, d] as [number, number]),
    };
  });
  mkdirSync(out, { recursive: true });
  for (const [t, u] of shots) {
    const short = [...marks]
      .reverse()
      .find((m) => m.name === "isle:view" && m.t <= t)?.detail?.short;
    writeFileSync(
      `${out}/${tag}-${String(Math.round(t)).padStart(5, "0")}-short${short ?? "x"}.jpg`,
      Buffer.from(u.split(",")[1]!, "base64"),
    );
  }
  const at = (name: string) => marks.find((m) => m.name === name)?.t;
  const ready = at("isle:ready");
  const views = marks.filter((m) => m.name === "isle:view");
  const complete = views.findLast(
    (m, i) => m.detail?.short === 0 && views[i + 1] === undefined,
  )?.t;
  // what the user sees: before the cover lifts (title card / iris) nothing counts
  const shownShort = views.filter((m, i) => {
    if (ready === undefined) return false;
    const end = views[i + 1]?.t ?? Infinity;
    return (m.detail?.short ?? 0) > 0 && end > ready;
  });
  const sumLt = (to: number) =>
    lt.filter(([t]) => t <= to).reduce((s, [, d]) => s + d, 0);
  const f = (x: number | undefined) =>
    x === undefined ? "—" : `${Math.round(x)} ms`;
  return [
    `  world ${f(at("isle:world"))} · scene ${f(at("isle:scene"))} · first frame ${f(views[0]?.t)} · ready ${f(ready)} · view complete ${f(complete)}`,
    `  engine ${f(engineFromNav)} after navigation · inputs in (from the engine): ${marks
      .filter((m) => m.name === "isle:input")
      .map((m) => `${String(m.detail?.input)}@${Math.round(m.t)}`)
      .join(" ")}`,
    `  previews ${f(at("isle:previews"))} · ocean texture ${f(at("isle:ocean"))} · sea colour ${f(at("isle:sea"))} · cost by ready ${JSON.stringify(marks.find((m) => m.name === "isle:ready")?.detail ?? null)}`,
    `  long tasks to complete: ${lt.filter(([t]) => t <= (complete ?? Infinity)).length} (sum ${f(sumLt(complete ?? Infinity))}, max ${f(Math.max(0, ...lt.filter(([t]) => t <= (complete ?? Infinity)).map(([, d]) => d)))})`,
    `  shown short of final after ready: ${shownShort.length ? shownShort.map((m) => `${m.detail?.short}/${m.detail?.of}@${Math.round(m.t)}`).join(" ") : "never"}`,
    `  view marks: ${views.map((m) => `${m.detail?.short}/${m.detail?.of}@${Math.round(m.t)}`).join(" ")}`,
  ];
}

await withBrowser(async (h) => {
  const lines: string[] = [];
  for (let run = 1; run <= runs; run++) {
    const { page } = await h.session({ viewport: VIEW, colorScheme: "light" });
    await page.addInitScript(installSampler);
    const cdp = profile ? await page.context().newCDPSession(page) : null;
    if (cdp) {
      await cdp.send("Profiler.enable");
      await cdp.send("Profiler.setSamplingInterval", { interval: 500 });
      await cdp.send("Profiler.start");
    }
    await page.goto(pathUrl("/isle"));
    const start = page.getByRole("button", { name: "Start", exact: true });
    await start.waitFor({ timeout: 120_000 });
    await page.waitForFunction(
      () => {
        const b = [...document.querySelectorAll("button")].find(
          (x) => x.textContent?.trim() === "Start",
        );
        return !!b && !b.disabled;
      },
      undefined,
      { timeout: 180_000, polling: "raf" },
    );
    await page.waitForTimeout(5000);
    lines.push(
      `run ${run}, opening:`,
      ...(await readTimeline(page, `run${run}-open`)),
    );
    if (cdp) {
      const { profile: p } = (await cdp.send("Profiler.stop")) as {
        profile: CpuProfile;
      };
      lines.push(...profileLines(p));
    }
    // Start, then into an app and Back: the island comes back with `resume`
    await start.click({ force: true });
    await page.waitForTimeout(2500);
    await page
      .locator(".isle-sr a")
      .first()
      .evaluate((a) => (a as HTMLElement).click());
    await page.waitForFunction(
      () => !document.querySelector(".isle-stage canvas"),
      undefined,
      { timeout: 30_000 },
    );
    await page.waitForTimeout(1500);
    if (cdp) await cdp.send("Profiler.start");
    await page.goBack();
    await page.waitForSelector(".isle-stage canvas", { timeout: 30_000 });
    await page.waitForTimeout(5000);
    lines.push(
      `run ${run}, coming back:`,
      ...(await readTimeline(page, `run${run}-back`)),
    );
    if (cdp) {
      const { profile: p } = (await cdp.send("Profiler.stop")) as {
        profile: CpuProfile;
      };
      lines.push(...profileLines(p));
    }
    await page.context().close();
  }
  console.log(`\nisle load timeline (samples in ${out}):`);
  for (const l of lines) console.log(l);
});
