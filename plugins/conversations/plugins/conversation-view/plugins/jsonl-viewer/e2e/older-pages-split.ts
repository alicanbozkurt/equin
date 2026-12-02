/**
 * What loading OLDER pages costs the main thread: opens `--conv` on its
 * latest events, scrolls its transcript to the top, and traces until the
 * loaded rows stop growing (or `--seconds`). Prints the pages that landed, the
 * main-thread CPU split by kind of work (script, style, layout, paint, GC),
 * per page, and — with `--cpu` — a sampled profile's JS self time by function.
 *
 *   ./equin run plugins/conversations/plugins/conversation-view/plugins/jsonl-viewer/e2e/older-pages-split.ts \
 *     --conv <id> [--seconds 15] [--cpu]
 */
import {
  arg,
  flag,
  numArg,
  pathUrl,
  report,
  withBrowser,
} from "@plugins/framework/plugins/tooling/plugins/e2e-harness/e2e";
import type { CDPSession, Page } from "playwright";
import { z } from "zod";
import type { E2eScript } from "@plugins/framework/plugins/tooling/plugins/e2e-harness/core";
import {
  RENDER_PROFILER_GLOBAL,
  type ProfilerReport,
  type RenderProfilerWindow,
} from "@plugins/debug/plugins/render-profiler/core";

export const e2e = {
  kind: "tool",
  target: "build",
  writes: false,
  run: {
    manual: ["arguments", "heavy"],
    why: "Chrome-trace split of a transcript loading its older pages; requires --conv.",
  },
} satisfies E2eScript;

const convId = arg("conv", "");
const seconds = numArg("seconds", 15);
const cpu = flag("cpu");
const renders = flag("renders");
// An annotated alias: the imported const has a *widening* literal type.
const PROFILER: typeof RENDER_PROFILER_GLOBAL = RENDER_PROFILER_GLOBAL;
/** Native or JS functions whose callers to list (comma-separated), with --cpu. */
const callersOf = arg("callers", "")
  .split(",")
  .filter((f) => f !== "");
let lastProfile: CpuProfile | null = null;

/** A sampled function's self time, by its nearest named callers (up to 4 frames). */
function callerChains(p: CpuProfile, fn: string): [string, number][] {
  const parent = new Map<number, number>();
  for (const n of p.nodes)
    for (const c of n.children ?? []) parent.set(c, n.id);
  const byId = new Map(p.nodes.map((n) => [n.id, n] as const));
  const self = new Map<number, number>();
  const samples = p.samples ?? [];
  const deltas = p.timeDeltas ?? [];
  for (let i = 0; i < samples.length; i++)
    self.set(samples[i]!, (self.get(samples[i]!) ?? 0) + (deltas[i] ?? 0));
  const out = new Map<string, number>();
  for (const [id, us] of self) {
    if (byId.get(id)?.callFrame.functionName !== fn) continue;
    const chain: string[] = [];
    let at = parent.get(id);
    while (at !== undefined && chain.length < 4) {
      const f = byId.get(at)!.callFrame;
      const file = /\/artifacts\/([^/]+)/.exec(f.url)?.[1] ?? "";
      chain.push(
        `${f.functionName || "(anon)"}@${file}:${f.lineNumber ?? 0}:${f.columnNumber ?? 0}`,
      );
      at = parent.get(at);
    }
    const k = chain.join(" < ");
    out.set(k, (out.get(k) ?? 0) + us);
  }
  return [...out.entries()].sort((a, b) => b[1] - a[1]);
}

const TraceEventSchema = z.looseObject({
  name: z.string(),
  ph: z.string(),
  ts: z.number(),
  dur: z.number().optional(),
  tdur: z.number().optional(),
  pid: z.number(),
  tid: z.number(),
  args: z
    .looseObject({
      name: z.string().optional(),
      // A Layout event's: how many layout objects were dirty, of how many.
      beginData: z
        .looseObject({
          dirtyObjects: z.number().optional(),
          totalObjects: z.number().optional(),
        })
        .optional(),
    })
    .optional(),
});
type TraceEvent = z.infer<typeof TraceEventSchema>;

const CATEGORIES = [
  "devtools.timeline",
  "disabled-by-default-devtools.timeline",
  "v8.execute",
  "v8",
].join(",");

/** Which bucket one trace event's self time is charged to. */
function bucketOf(name: string, inScript: boolean): string {
  if (name === "Layout") return inScript ? "layout (forced)" : "layout";
  if (name === "UpdateLayoutTree" || name === "RecalculateStyles")
    return inScript ? "style (forced)" : "style";
  if (
    name === "Paint" ||
    name === "PrePaint" ||
    name === "Layerize" ||
    name === "UpdateLayer" ||
    name === "UpdateLayerTree" ||
    name === "Commit" ||
    name === "CompositeLayers" ||
    name === "PaintImage" ||
    name === "IntersectionObserverController::computeIntersections" ||
    name === "ScrollLayer"
  )
    return "paint";
  if (/GC|Scavenge|MarkCompact|MinorMS/.test(name)) return "gc";
  if (
    name === "FunctionCall" ||
    name === "EvaluateScript" ||
    name === "v8.compile" ||
    name === "v8.compileModule" ||
    name === "v8.evaluateModule" ||
    name === "TimerFire" ||
    name === "FireAnimationFrame" ||
    name === "EventDispatch" ||
    name === "RunMicrotasks" ||
    name === "V8.Execute" ||
    name.startsWith("v8.")
  )
    return "script";
  if (name === "ParseHTML" || name === "ParseAuthorStyleSheet") return "parse";
  if (name === "RunTask" || name === "ThreadControllerImpl::RunTask")
    return "other (task)";
  return `other: ${name}`;
}

const SCRIPT_ROOTS = new Set([
  "FunctionCall",
  "EvaluateScript",
  "TimerFire",
  "FireAnimationFrame",
  "EventDispatch",
  "RunMicrotasks",
  "V8.Execute",
]);

interface Split {
  total: number;
  buckets: Map<string, number>;
  byName: Map<string, number>;
  longest: number;
  /** The longest task (the open's commit), split the same way. */
  longestBuckets: Map<string, number>;
  /** CPU of every task over 16 ms (a frame's budget): what the reader waits through. */
  blocking: number;
}

function split(events: TraceEvent[]): Split {
  const mainThreads = new Set(
    events
      .filter(
        (e) => e.name === "thread_name" && e.args?.name === "CrRendererMain",
      )
      .map((e) => `${e.pid}:${e.tid}`),
  );
  const runTime = new Map<string, number>();
  for (const e of events)
    if (e.name === "RunTask" && mainThreads.has(`${e.pid}:${e.tid}`))
      runTime.set(
        `${e.pid}:${e.tid}`,
        (runTime.get(`${e.pid}:${e.tid}`) ?? 0) + (e.dur ?? 0),
      );
  const main = [...runTime.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  if (main === undefined) throw new Error("no renderer main thread in trace");
  const onMain = events
    .filter((e) => `${e.pid}:${e.tid}` === main && e.ph === "X")
    .sort((a, b) => a.ts - b.ts || (b.dur ?? 0) - (a.dur ?? 0));
  const buckets = new Map<string, number>();
  const byName = new Map<string, number>();
  const perTask = new Map<TraceEvent, Map<string, number>>();
  const stack: { e: TraceEvent; child: number; inScript: boolean }[] = [];
  const close = (upTo: number) => {
    while (stack.length > 0) {
      const top = stack[stack.length - 1]!;
      if (top.e.ts + (top.e.dur ?? 0) > upTo) break;
      stack.pop();
      const self = Math.max(0, (top.e.tdur ?? top.e.dur ?? 0) - top.child);
      const parentScript = stack.some((s) => SCRIPT_ROOTS.has(s.e.name));
      const b = bucketOf(top.e.name, parentScript);
      buckets.set(b, (buckets.get(b) ?? 0) + self);
      byName.set(top.e.name, (byName.get(top.e.name) ?? 0) + self);
      const root = stack[0]?.e ?? top.e;
      const per = perTask.get(root) ?? new Map<string, number>();
      per.set(b, (per.get(b) ?? 0) + self);
      perTask.set(root, per);
    }
  };
  for (const e of onMain) {
    close(e.ts);
    if (stack.length > 0)
      stack[stack.length - 1]!.child += e.tdur ?? e.dur ?? 0;
    stack.push({ e, child: 0, inScript: false });
  }
  close(Infinity);
  const tasks = onMain.filter((e) => e.name === "RunTask");
  const cpuOf = (t: TraceEvent) => t.tdur ?? t.dur ?? 0;
  const top = [...tasks].sort((a, b) => cpuOf(b) - cpuOf(a))[0];
  return {
    longestBuckets: (top && perTask.get(top)) ?? new Map(),
    blocking: tasks
      .filter((t) => cpuOf(t) > 16_000)
      .reduce((n, t) => n + cpuOf(t), 0),
    total: tasks.reduce((n, t) => n + (t.tdur ?? t.dur ?? 0), 0),
    buckets,
    byName,
    longest: Math.max(0, ...tasks.map((t) => t.tdur ?? t.dur ?? 0)),
  };
}

async function trace(cdp: CDPSession, act: () => Promise<void>) {
  const collected: TraceEvent[] = [];
  const onData = (e: { value: Record<string, unknown>[] }) => {
    for (const raw of e.value) collected.push(TraceEventSchema.parse(raw));
  };
  cdp.on("Tracing.dataCollected", onData);
  const done = new Promise<void>((resolve) =>
    cdp.once("Tracing.tracingComplete", () => resolve()),
  );
  await cdp.send("Tracing.start", {
    categories: CATEGORIES,
    transferMode: "ReportEvents",
  });
  await act();
  await cdp.send("Tracing.end");
  await done;
  cdp.off("Tracing.dataCollected", onData);
  return collected;
}

const ms = (us: number) => `${(us / 1000).toFixed(0)} ms`;

/** A V8 CPU profile's self time per script URL (the plugin artifact a module came from). */
interface CpuProfile {
  nodes: {
    id: number;
    callFrame: {
      functionName: string;
      url: string;
      lineNumber?: number;
      columnNumber?: number;
    };
    children?: number[];
  }[];
  samples?: number[];
  timeDeltas?: number[];
}
function selfByModule(p: CpuProfile, byFunction = false): Map<string, number> {
  const byId = new Map(p.nodes.map((n) => [n.id, n] as const));
  const out = new Map<string, number>();
  const samples = p.samples ?? [];
  const deltas = p.timeDeltas ?? [];
  for (let i = 0; i < samples.length; i++) {
    const n = byId.get(samples[i]!);
    if (!n) continue;
    const url = n.callFrame.url;
    const key =
      url === ""
        ? `(${n.callFrame.functionName || "native"})`
        : (/\/(?:artifacts|assets|vendor)\/([^?#]+)/.exec(url)?.[1] ?? url)
            .split("/")
            .slice(0, 3)
            .join("/");
    const k2 = byFunction
      ? `${n.callFrame.functionName || "(anon)"}  ${key}`
      : key;
    out.set(k2, (out.get(k2) ?? 0) + (deltas[i] ?? 0));
  }
  return out;
}

/** Loaded rows, and where the reader sits. */
async function state(page: Page) {
  return page.evaluate(() => {
    const scroller = [...document.querySelectorAll("[data-pane-scroll]")].find(
      (s) => s.querySelector("[data-event-key]"),
    );
    if (!scroller) return null;
    return {
      rows: scroller.querySelectorAll("[data-event-key]").length,
      elements: scroller.querySelectorAll("*").length,
      scrollTop: Math.round(scroller.scrollTop),
    };
  });
}

await withBrowser(async (h) => {
  const r = report("older pages split");
  if (convId === "") r.fail("args", "pass --conv");
  const { page } = await h.session();
  await page.goto(pathUrl(`/agents/c/${convId}`));
  await page.waitForSelector("[data-event-key]", { timeout: 90_000 });
  await page.waitForTimeout(4000);
  const before = await state(page);
  r.note(`opened: ${before?.rows} rows, ${before?.elements} elements`);
  const cdp = await page.context().newCDPSession(page);
  if (cpu) {
    await cdp.send("Profiler.enable");
    await cdp.send("Profiler.setSamplingInterval", { interval: 200 });
    await cdp.send("Profiler.start");
  }
  if (renders) {
    await page.waitForFunction(
      (g: typeof RENDER_PROFILER_GLOBAL) =>
        typeof (window as RenderProfilerWindow)[g] !== "undefined",
      PROFILER,
      { timeout: 60_000 },
    );
    await page.evaluate(
      ({ g, ms }: { g: typeof RENDER_PROFILER_GLOBAL; ms: number }) =>
        (window as RenderProfilerWindow)[g]!.start({ maxDurationMs: ms }),
      { g: PROFILER, ms: seconds * 1000 + 10_000 },
    );
  }
  const landings: string[] = [];
  const events = await trace(cdp, async () => {
    // The reader's own scroll: a wheel up to the very top.
    const box = await page
      .locator("[data-pane-scroll]")
      .filter({ has: page.locator("[data-event-key]") })
      .boundingBox();
    if (box)
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.wheel(0, -1_000_000);
    const t0 = Date.now();
    let last = before?.rows ?? 0;
    let quietSince = Date.now();
    while (Date.now() - t0 < seconds * 1000) {
      await page.waitForTimeout(250);
      const s = await state(page);
      if (s && s.rows !== last) {
        landings.push(
          `${Date.now() - t0} ms: ${s.rows} rows (scrollTop ${s.scrollTop})`,
        );
        last = s.rows;
        quietSince = Date.now();
      } else if (Date.now() - quietSince > 3000) break;
    }
  });
  const after = await state(page);
  if (renders) {
    const rep: ProfilerReport = await page.evaluate(
      (g: typeof RENDER_PROFILER_GLOBAL) => {
        const api = (window as RenderProfilerWindow)[g]!;
        api.stop();
        return api.getReport();
      },
      PROFILER,
    );
    // A build whose profiler predates `updates` / `updated` shows them as "?".
    const updates: ProfilerReport["updates"] | undefined = rep.updates;
    const updatedOf = (c: (typeof rep.commits)[number]) => {
      const n: number | undefined = c.updated;
      return n;
    };
    const big = rep.commits.filter((c) => c.rendered + c.mounted >= 200);
    r.note(
      `  commits ${rep.totalCommits}; component fibers rendered ${rep.commits.reduce((n, c) => n + c.rendered, 0)}, of them re-rendered in place ${updates === undefined ? "?" : rep.commits.reduce((n, c) => n + (updatedOf(c) ?? 0), 0)}; fibers mounted ${rep.commits.reduce((n, c) => n + c.mounted, 0)}`,
    );
    r.note(
      `  re-rendered in place, by component: ${(updates ?? [])
        .slice(0, 15)
        .map((u) => `${u.name} ${u.count}`)
        .join(", ")}`,
    );
    // A row already drawn must update in place, never be rebuilt.
    r.note(
      `  remounts: ${
        rep.remounts
          .slice(0, 8)
          .map((m) => `${m.fromType}→${m.toType} ×${m.count} (${m.cause})`)
          .join(", ") || "none"
      }`,
    );
    r.note(
      "  large commits — ms, rendered, of them re-rendered in place, mounted, tree size:",
    );
    for (const c of big)
      r.note(
        `    ${c.atMs.toFixed(0).padStart(6)}  ${String(c.rendered).padStart(6)}  ${String(updatedOf(c) ?? "?").padStart(6)}  ${String(c.mounted).padStart(6)}  ${String(c.treeSize).padStart(7)}  ${c.initiators
          .slice(0, 3)
          .map((i) => `${i.name} ${i.rendered}`)
          .join(", ")}`,
      );
  }
  const s = split(events);
  const pages = Math.max(
    1,
    Math.round(((after?.rows ?? 0) - (before?.rows ?? 0)) / 50),
  );
  r.note(`landed: ${landings.join(" · ")}`);
  r.note(
    `main thread ${ms(s.total)} for ~${pages} pages (${ms(s.total / pages)} per page); longest task ${ms(s.longest)}; tasks over 16 ms ${ms(s.blocking)}`,
  );
  r.note(
    `  by kind: ${[...s.buckets.entries()]
      .filter(([, us]) => us >= 1000)
      .sort((a, b) => b[1] - a[1])
      .map(([k, us]) => `${k} ${ms(us)}`)
      .join(" · ")}`,
  );
  r.note(
    `  by trace event: ${[...s.byName.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 14)
      .map(([k, us]) => `${k} ${ms(us)}`)
      .join(" · ")}`,
  );
  // Each long layout: whether it laid out what landed or the whole transcript.
  const layouts = events.filter(
    (e) => e.name === "Layout" && e.ph === "X" && (e.dur ?? 0) >= 5_000,
  );
  r.note(
    `  layouts over 5 ms (duration, dirty / total layout objects): ${layouts
      .map(
        (e) =>
          `${ms(e.dur ?? 0)} ${e.args?.beginData?.dirtyObjects ?? "?"}/${e.args?.beginData?.totalObjects ?? "?"}`,
      )
      .join(" · ")}`,
  );
  r.note(
    `  ended with ${after?.rows} rows, ${after?.elements} elements, scrollTop ${after?.scrollTop}`,
  );
  if (cpu) {
    const { profile } = (await cdp.send("Profiler.stop")) as {
      profile: CpuProfile;
    };
    lastProfile = profile;
    r.note("  JS self time by function (sampled):");
    for (const [k, us] of [...selfByModule(profile, true).entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 30))
      r.note(`    ${ms(us).padStart(7)}  ${k}`);
  }
  if (cpu && callersOf.length > 0) {
    for (const fn of callersOf) {
      r.note(`  callers of ${fn} (self time, by caller chain):`);
      for (const [k, us] of callerChains(lastProfile!, fn).slice(0, 12))
        r.note(`    ${ms(us).padStart(7)}  ${k}`);
    }
  }
  r.ok("the transcript drew rows", (after?.rows ?? 0) > 0);
  await r.finish();
});
