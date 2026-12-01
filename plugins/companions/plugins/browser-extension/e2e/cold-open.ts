/**
 * A cold open of the real toolbar popup: Chromium with the built shell loaded
 * unpacked, a fresh profile per iteration (so every module of the panel is
 * downloaded, as on the first open after a deploy), the popup opened as
 * Chrome opens it from the toolbar (`chrome.action.openPopup()` from the
 * service worker) — not as a tab, which is always visible.
 *
 *   ./equin run plugins/companions/plugins/browser-extension/e2e/cold-open.ts \
 *     [--iterations 3] [--busy N] [--headed] [--url http://equin.localhost:<port>]
 *
 * Chrome keeps a popup hidden until its document has stopped loading, frames
 * included. Per iteration it prints, from the popup's own lifecycle trace
 * (`browser-extension/popup-trace.ts`, read from the popup's localStorage):
 * when the popup became visible, when its frame loaded and when the panel said
 * hello (its code ran) — and the panel's first paint on the same clock.
 *
 * --busy N   N CPU-spinning children at background priority for the whole run
 *            (standing in for agent builds); always killed at the end.
 * --busy-foreground  the spinners run at normal priority instead, competing
 *            with Chrome itself (a host loaded by work not darwinbg'd).
 */
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { loadavg, tmpdir } from "node:os";
import { join } from "node:path";
import type { Subprocess } from "bun";
import {
  flag,
  numArg,
  onBeforeFinish,
  report,
  targetNamespace,
  usage,
} from "@plugins/framework/plugins/tooling/plugins/e2e-harness/e2e";
import { ensureDepViaCli } from "@plugins/infra/plugins/deps/deps";
import { launchPersistentChromium } from "@plugins/infra/plugins/deps/plugins/playwright-browser/deps";
import { chromium } from "@plugins/infra/plugins/safe-fetch/plugins/browser-fetch/deps";
import { backgroundArgv } from "@plugins/packages/plugins/spawn-priority/core";
import {
  EXTENSION_ID,
  PopupTraceSchema,
  type PopupTrace,
} from "@plugins/companions/plugins/browser-extension/core";
import {
  browserExtensionRoot,
  SHELL_FOLDER,
} from "@plugins/companions/plugins/browser-extension/data-dirs";
import type { E2eScript } from "@plugins/framework/plugins/tooling/plugins/e2e-harness/core";

export const e2e = {
  kind: "tool",
  target: "build",
  writes: false,
  run: {
    manual: ["native-helper"],
    why: "Loads the built browser extension unpacked into Chromium and opens its toolbar popup.",
  },
} satisfies E2eScript;

const iterations = numArg("iterations", 3);
const busy = numArg("busy", 0);
const TIMEOUT_MS = 60_000;
if (!Number.isInteger(iterations) || iterations < 1)
  usage(`--iterations expects a positive integer, got ${iterations}`);
if (!Number.isInteger(busy) || busy < 0)
  usage(`--busy expects a non-negative integer, got ${busy}`);

const r = report("browser extension cold open");
const shell = join(browserExtensionRoot(targetNamespace()), SHELL_FOLDER);
console.log(`shell: ${shell}`);
const loadStart = loadavg();

/**
 * A spinner that ends itself after a bound, so a run that hangs or dies
 * without killing its children never leaves the host loaded.
 */
const SPIN = `const end = Date.now() + ${5 * 60_000}; while (Date.now() < end) {}`;
const spinners: Subprocess[] = [];
function killSpinners(): void {
  for (const s of spinners.splice(0)) s.kill("SIGKILL");
}
if (busy > 0) {
  for (let i = 0; i < busy; i++)
    spinners.push(
      Bun.spawn(
        flag("busy-foreground")
          ? [process.execPath, "-e", SPIN]
          : backgroundArgv([process.execPath, "-e", SPIN]),
        {
          stdio: ["ignore", "ignore", "ignore"],
        },
      ),
    );
  onBeforeFinish(async () => killSpinners());
  process.on("exit", killSpinners);
  process.on("SIGINT", () => {
    killSpinners();
    process.exit(130);
  });
}

const installed = await ensureDepViaCli(chromium, {
  stdio: "inherit",
  grant: null,
});

interface Open {
  /** ms after the popup's open, per trace event kind (the first of each). */
  at: Record<string, number>;
  /** The panel's first paint, ms after the popup's open. */
  panelFirstPaint: number | null;
  /** Requests the panel's page made before its hello. */
  panelRequests: number;
}

const first = (trace: PopupTrace, kind: string, detail?: string) =>
  trace.events.find(
    (e) => e.kind === kind && (detail === undefined || e.detail === detail),
  )?.at;

interface CdpTarget {
  evaluate<T>(expression: string): Promise<T>;
  close(): void;
}

/**
 * A page-like target of the browser (the popup, its out-of-process frame),
 * found on the DevTools endpoint's target list once it exists, with a
 * Runtime.evaluate over its own socket.
 */
async function cdpTarget(
  port: string | undefined,
  match: (t: { type: string; url: string }) => boolean,
): Promise<CdpTarget> {
  if (port === undefined) throw new Error("DevToolsActivePort names no port");
  const deadline = Date.now() + TIMEOUT_MS;
  let found: { webSocketDebuggerUrl: string } | undefined;
  while (found === undefined) {
    const list = (await (
      await fetch(`http://127.0.0.1:${port}/json/list`)
    ).json()) as { type: string; url: string; webSocketDebuggerUrl: string }[];
    found = list.find(match);
    if (found === undefined) {
      if (Date.now() > deadline)
        throw new Error("the target never appeared on the DevTools list");
      await Bun.sleep(20);
    }
  }
  const ws = new WebSocket(found.webSocketDebuggerUrl);
  await new Promise<void>((resolve, reject) => {
    ws.onopen = () => resolve();
    ws.onerror = () => reject(new Error("DevTools socket failed to open"));
  });
  let nextId = 0;
  const pending = new Map<number, (m: unknown) => void>();
  ws.onmessage = (e) => {
    const m = JSON.parse(String(e.data)) as { id?: number };
    if (m.id !== undefined) pending.get(m.id)?.(m);
  };
  return {
    async evaluate<T>(expression: string): Promise<T> {
      const id = ++nextId;
      const reply = (await new Promise<unknown>((resolve, reject) => {
        pending.set(id, resolve);
        setTimeout(
          () => reject(new Error(`DevTools call got no reply: ${expression}`)),
          TIMEOUT_MS,
        );
        ws.send(
          JSON.stringify({
            id,
            method: "Runtime.evaluate",
            params: { expression, returnByValue: true, awaitPromise: true },
          }),
        );
      })) as {
        result?: { result: { value: T }; exceptionDetails?: { text: string } };
        error?: { message: string };
      };
      if (reply.error) throw new Error(reply.error.message);
      if (reply.result?.exceptionDetails)
        throw new Error(reply.result.exceptionDetails.text);
      return reply.result!.result.value;
    },
    close: () => ws.close(),
  };
}

async function coldOpen(): Promise<Open> {
  const profile = await mkdtemp(join(tmpdir(), "equin-extension-cold-"));
  const context = await launchPersistentChromium(installed, profile, {
    signals: "playwright",
    headless: false,
    // As a person's Chrome runs: Playwright's defaults turn off the
    // backgrounding Chrome applies to a page nobody can see (the popup, until
    // it is shown).
    ignoreDefaultArgs: [
      "--disable-renderer-backgrounding",
      "--disable-background-timer-throttling",
      "--disable-backgrounding-occluded-windows",
    ],
    args: [
      ...(flag("headed") ? [] : ["--headless=new"]),
      `--disable-extensions-except=${shell}`,
      `--load-extension=${shell}`,
      "--remote-debugging-port=0",
    ],
  });
  try {
    const tab = context.pages()[0] ?? (await context.newPage());
    await tab.goto("about:blank");
    await tab.bringToFront();
    const worker =
      context.serviceWorkers().find((w) => w.url().includes(EXTENSION_ID)) ??
      (await context.waitForEvent("serviceworker", {
        predicate: (w) => w.url().includes(EXTENSION_ID),
        timeout: TIMEOUT_MS,
      }));
    await worker.evaluate(() =>
      (
        globalThis as unknown as {
          chrome: { action: { openPopup(): Promise<void> } };
        }
      ).chrome.action.openPopup(),
    );
    // Playwright does not surface a toolbar popup as a page: its targets are
    // reached over the browser's own DevTools endpoint.
    const port = (
      await readFile(join(profile, "DevToolsActivePort"), "utf8")
    ).split("\n")[0];
    const popup = await cdpTarget(port, (t) => t.url.endsWith("/popup.html"));
    // The trace lives in the popup's own localStorage: wait for the hello.
    const deadline = Date.now() + TIMEOUT_MS;
    let raw = "null";
    for (;;) {
      raw = await popup.evaluate<string>(
        `localStorage.getItem("equin.popup-trace.current") ?? "null"`,
      );
      if (raw.includes('"hello"')) break;
      if (Date.now() > deadline)
        throw new Error(`no hello within ${TIMEOUT_MS} ms: ${raw}`);
      await Bun.sleep(50);
    }
    const trace = PopupTraceSchema.parse(JSON.parse(raw));
    const popupOrigin = await popup.evaluate<number>("performance.timeOrigin");
    popup.close();
    const frame = await cdpTarget(port, (t) =>
      t.url.includes("/home/browser-extension"),
    );
    const panel = JSON.parse(
      await frame.evaluate<string>(`JSON.stringify({
        origin: performance.timeOrigin,
        firstPaint: performance.getEntriesByType("paint").find((p) => p.name === "first-paint")?.startTime ?? null,
        requests: performance.getEntriesByType("resource").length,
      })`),
    ) as { origin: number; firstPaint: number | null; requests: number };
    frame.close();
    const at: Record<string, number> = {};
    for (const [label, kind, detail] of [
      ["visible", "visibility", "visible"],
      ["frame-load", "frame-load", undefined],
      ["hello", "hello", undefined],
    ] as const) {
      const t = first(trace, kind, detail);
      if (t !== undefined) at[label] = t;
    }
    // The popup's own open is its trace's zero (performance.now() at module
    // start ≈ its timeOrigin + a few ms); the panel's clock is shifted onto it.
    const shift = panel.origin - popupOrigin;
    return {
      at,
      panelFirstPaint:
        panel.firstPaint === null ? null : Math.round(panel.firstPaint + shift),
      panelRequests: panel.requests,
    };
  } finally {
    await context.close();
    await rm(profile, { recursive: true, force: true });
  }
}

const runs: Open[] = [];
for (let i = 0; i < iterations; i++) {
  const run = await coldOpen();
  runs.push(run);
  console.log(
    `#${i + 1}: visible ${run.at.visible ?? "—"} ms · panel first paint ${run.panelFirstPaint ?? "—"} ms · frame-load ${run.at["frame-load"] ?? "—"} ms · hello ${run.at.hello ?? "—"} ms · panel requests ${run.panelRequests}`,
  );
}

const median = (xs: number[]): number | null => {
  if (xs.length === 0) return null;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)] ?? null;
};
const col = (pick: (o: Open) => number | null | undefined) =>
  median(runs.map(pick).filter((x): x is number => typeof x === "number"));
const loadEnd = loadavg();
console.log(
  `SUMMARY cold-open n=${runs.length} busy=${busy}${flag("busy-foreground") ? " (foreground)" : ""}: visible ${col((o) => o.at.visible)} ms | panel first paint ${col((o) => o.panelFirstPaint)} ms | frame-load ${col((o) => o.at["frame-load"])} ms | hello ${col((o) => o.at.hello)} ms | load ${loadStart[0]?.toFixed(1)}→${loadEnd[0]?.toFixed(1)}`,
);
r.ok(
  "every open reached the panel's hello",
  runs.every((o) => o.at.hello !== undefined),
);
await r.finish();
