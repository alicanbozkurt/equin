// How long "Back to Library" takes: from the click on the player's Back to
// Library button until the player has left the screen (the pane surface holds
// the old screen until the Library's deferred render commits), per run, with
// the main thread's long tasks. --cpu-profile adds a V8 sampling profile of
// the hold, self time ranked by function and by code file.
//
// Usage:
//   ./equin run plugins/apps/plugins/sonata/plugins/library/e2e/back-to-library.ts \
//     [--song <song id>] [--runs 3] [--cpu-profile]

import {
  arg,
  numArg,
  flag,
  pathUrl,
  withBrowser,
} from "@plugins/framework/plugins/tooling/plugins/e2e-harness/e2e";
import type { E2eScript } from "@plugins/framework/plugins/tooling/plugins/e2e-harness/core";

export const e2e = {
  kind: "tool",
  target: "build",
  writes: false,
  run: {
    manual: ["arguments"],
    why: "Timing tool: needs a song id of the target's library (--song).",
  },
} satisfies E2eScript;

const song = arg("song");
const runs = numArg("runs", 3);
const cpuProfile = flag("cpu-profile");
const trace = flag("trace");
const ws = flag("ws");
/** The Library view to return to (its id in sonata.library), e.g. `longest`. */
const view = arg("view");
if (song === undefined) throw new Error("--song <song id> is required");

interface ProfileNode {
  id: number;
  callFrame: { functionName: string; url: string; lineNumber: number };
}
interface CpuProfile {
  nodes: ProfileNode[];
  samples: number[];
  timeDeltas: number[];
}

const BACK = 'button[aria-label="Back to Library"]';
const times: number[] = [];

const ok = await withBrowser(async (h) => {
  for (let i = 0; i < runs; i++) {
    const { page } = await h.session();
    // The user's flow: the Library first, then the song opened in-app (its
    // row's link), then Back to Library.
    await page.goto(
      pathUrl(view ? `/sonata;view.sonata.library=${view}` : "/sonata"),
    );
    // Any row drawn: the Library is up. A windowed view need not draw the
    // song's own row, and its first row in the DOM is the window's invisible
    // probe — so attached, not visible.
    await page
      .locator("[data-row-key]")
      .first()
      .waitFor({ state: "attached", timeout: 60_000 });
    await page.waitForTimeout(3000);
    await page.evaluate((path: string) => {
      window.history.pushState(null, "", path);
      window.dispatchEvent(new PopStateEvent("popstate"));
    }, `/sonata/song/${song}`);
    await page.locator(BACK).first().waitFor({ timeout: 60_000 });
    // Let the player and the deferred plugin tier settle.
    await page.waitForTimeout(4000);
    const cdp = cpuProfile ? await page.context().newCDPSession(page) : null;
    if (cdp) {
      await cdp.send("Profiler.enable");
      await cdp.send("Profiler.setSamplingInterval", { interval: 200 });
      await cdp.send("Profiler.start");
    }
    const browser = page.context().browser()!;
    const frames: string[] = [];
    let clickAt = 0;
    if (ws)
      page.on("websocket", (sock) => {
        const log = (dir: string, payload: string | Buffer) => {
          if (clickAt === 0) return;
          const text =
            typeof payload === "string" ? payload : payload.toString();
          frames.push(
            `${String(Date.now() - clickAt).padStart(5)} ${dir} ${text.slice(0, 160)}`,
          );
        };
        sock.on("framesent", (f) => log("→", f.payload));
        sock.on("framereceived", (f) => log("←", f.payload));
      });
    if (ws) {
      // Sockets opened before this listener: reload so the listener sees them.
      await page.reload();
      await page.locator(BACK).first().waitFor({ timeout: 60_000 });
      await page.waitForTimeout(4000);
    }
    clickAt = Date.now();
    if (trace)
      await browser.startTracing(page, {
        categories: [
          "devtools.timeline",
          "disabled-by-default-devtools.timeline",
        ],
      });
    const r = await page.evaluate(async (sel: string) => {
      const btn = document.querySelector<HTMLElement>(sel)!;
      const longs: number[] = [];
      const po = new PerformanceObserver((l) => {
        for (const e of l.getEntries()) longs.push(Math.round(e.duration));
      });
      po.observe({ type: "longtask" });
      const marks: string[] = [];
      const at = () => Math.round(performance.now() - t0);
      // The WEBGL_lose_context interface has no global: reach its prototype
      // through a throwaway context's extension object.
      const probeGl = document.createElement("canvas").getContext("webgl");
      const lc = probeGl?.getExtension("WEBGL_lose_context");
      const proto = lc
        ? (Object.getPrototypeOf(lc) as { loseContext(): void })
        : null;
      const origLose = proto?.loseContext;
      if (proto && origLose)
        proto.loseContext = function (this: unknown) {
          const s = at();
          origLose.call(this);
          marks.push(`loseContext ${s}→${at()}`);
        };
      const gpuProto = (
        globalThis as unknown as {
          GPUDevice?: { prototype: { destroy(): void } };
        }
      ).GPUDevice?.prototype;
      const origDestroy = gpuProto?.destroy;
      if (gpuProto && origDestroy)
        gpuProto.destroy = function (this: unknown) {
          const s = at();
          origDestroy.call(this);
          marks.push(`GPUDevice.destroy ${s}→${at()}`);
        };
      const mo = new MutationObserver(() => {
        if (!btn.isConnected) {
          marks.push(`removed(mo) ${at()}`);
          mo.disconnect();
        }
      });
      mo.observe(document.body, { childList: true, subtree: true });
      const t0 = performance.now();
      btn.click();
      let gone = -1;
      let lastRows = -1;
      while (performance.now() - t0 < 10_000) {
        await new Promise((res) => requestAnimationFrame(res));
        if (!btn.isConnected && gone < 0) gone = at();
        const rows = document.querySelectorAll("[data-row-key]").length;
        if (gone >= 0 && rows !== lastRows) marks.push(`rows ${rows} @${at()}`);
        lastRows = rows;
        if (gone >= 0 && performance.now() - t0 > gone + 1500) break;
      }
      po.disconnect();
      if (proto && origLose) proto.loseContext = origLose;
      if (gpuProto && origDestroy) gpuProto.destroy = origDestroy;
      return {
        gone,
        longs,
        marks,
        url: location.pathname,
        nodes: document.querySelectorAll("*").length,
      };
    }, BACK);
    times.push(r.gone);
    if (ws)
      console.log(
        frames.filter((f) => !/"t":"(pong|ping)"/.test(f)).join("\n"),
      );
    if (trace) {
      const buf = await browser.stopTracing();
      const { traceEvents } = JSON.parse(buf.toString()) as {
        traceEvents: {
          name: string;
          ph: string;
          dur?: number;
          ts: number;
          tid: number;
          args?: {
            data?: { stackTrace?: { functionName: string; url: string }[] };
          };
        }[];
      };
      // Renderer main thread: the thread running the most FunctionCall time.
      const byTid = new Map<number, number>();
      for (const e of traceEvents)
        if (e.name === "FunctionCall" && e.dur)
          byTid.set(e.tid, (byTid.get(e.tid) ?? 0) + e.dur);
      const main = [...byTid].sort((a, b) => b[1] - a[1])[0]?.[0];
      const names = new Map<string, number>();
      const forced = new Map<string, number>();
      for (const e of traceEvents) {
        if (e.tid !== main || e.ph !== "X" || !e.dur) continue;
        names.set(e.name, (names.get(e.name) ?? 0) + e.dur / 1000);
        const st = e.args?.data?.stackTrace;
        if (
          (e.name === "UpdateLayoutTree" || e.name === "Layout") &&
          st?.length
        ) {
          const k = `${e.name} ← ${st
            .slice(0, 2)
            .map((f) => f.functionName || "(anon)")
            .join(" ← ")}`;
          forced.set(k, (forced.get(k) ?? 0) + e.dur / 1000);
        }
      }
      const top = (m: Map<string, number>, n: number) =>
        [...m]
          .sort((a, b) => b[1] - a[1])
          .slice(0, n)
          .map(([k, v]) => `  ${v.toFixed(0).padStart(5)} ms  ${k}`)
          .join("\n");
      console.log(
        `main-thread events (inclusive, nested ones overlap):\n${top(names, 18)}`,
      );
      console.log(`forced style/layout by JS caller:\n${top(forced, 12)}`);
    }
    console.log(
      `run ${i + 1}: player left after ${r.gone} ms · long tasks ${r.longs.join(", ")} ms · ${r.nodes} elements · ${r.marks.join(" · ")} · ${r.url}`,
    );
    if (cdp) {
      const { profile } = (await cdp.send("Profiler.stop")) as unknown as {
        profile: CpuProfile;
      };
      const byId = new Map(profile.nodes.map((n) => [n.id, n]));
      const fn = new Map<string, number>();
      const file = new Map<string, number>();
      profile.samples.forEach((id, k) => {
        const n = byId.get(id)!;
        const dt = (profile.timeDeltas[k] ?? 0) / 1000;
        const f = n.callFrame;
        const short = f.url.split("/").slice(-2).join("/");
        const fk = `${f.functionName || "(anon)"} ${short}:${f.lineNumber}`;
        fn.set(fk, (fn.get(fk) ?? 0) + dt);
        const pk = f.url ? short.split(".")[0]! : f.functionName;
        file.set(pk, (file.get(pk) ?? 0) + dt);
      });
      const top = (m: Map<string, number>, n: number) =>
        [...m]
          .sort((a, b) => b[1] - a[1])
          .slice(0, n)
          .map(([k, v]) => `  ${v.toFixed(0).padStart(5)} ms  ${k}`)
          .join("\n");
      console.log(`self time by file:\n${top(file, 15)}`);
      console.log(`self time by function:\n${top(fn, 30)}`);
    }
    await page.close();
  }
  return true;
});
if (!ok) process.exit(1);
const sorted = [...times].sort((a, b) => a - b);
console.log(
  `median: player left after ${sorted[Math.floor(sorted.length / 2)]} ms over ${times.length} runs`,
);
