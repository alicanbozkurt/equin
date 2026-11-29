/**
 * A persistent Chromium Playwright drives with NONE of its page defaults —
 * `launchBarePersistentChromium`. Playwright's own launch sets, on every page
 * it attaches to, `Emulation.setFocusEmulationEnabled`, and Chromium counts
 * that session as a capturer of the page (`IncrementCapturerCount`), which
 * keeps it VISIBLE: a background tab, a tab of a minimized window, a page
 * nobody looks at — each keeps rendering and compositing at full rate,
 * whatever else is done to it (measured 2026-11-29, Chrome for Testing 158:
 * four animated background tabs held the GPU process at 45% with no
 * screencast; with no session emulating focus they were `hidden` and cost 0).
 * No session of ours can undo it — the count is per session — and no launch
 * option turns it off. `connectOverCDP(transport, { noDefaults: true })` does,
 * so this launches Chromium itself, on the exact command line Playwright would
 * (`playwrightArgv`), and connects over Chromium's own debugging pipe (fds 3
 * and 4: no TCP port another process could reach).
 *
 * What the caller then owns, which Playwright's launch did:
 * - **Visibility.** A page is hidden unless some session emulates focus:
 *   `Emulation.setFocusEmulationEnabled { enabled: true }` on a CDP session of
 *   the caller's makes it visible (painting, screencast frames), `false`
 *   hides it again.
 * - **Downloads** are the browser's own: no Playwright `download` event.
 *   `Browser.setDownloadBehavior` on a browser CDP session (with
 *   `eventsEnabled`) and its `Browser.downloadWillBegin` / `downloadProgress`
 *   events (`filePath` once completed).
 * - **Viewport, user agent, media, locale, fonts**: none emulated — the page
 *   follows the OS (dark mode included; Playwright's launch forced a light
 *   scheme) and, headless, the shell's own default fonts.
 *
 * `close()` ends the pipe; Chromium then shuts down as on a quit (profile
 * flushed — measured: cookies and localStorage survive a relaunch), and it
 * resolves once the process exited. The pipe also ends with this process,
 * however it dies, so Chromium never outlives it.
 */
import { spawn } from "node:child_process";
import type { Readable, Writable } from "node:stream";
import type { BrowserContext } from "playwright";
import type { Ready } from "@plugins/infra/plugins/deps/deps";
import { armAwakeDeadline } from "@plugins/packages/plugins/deadline/core";
import { readBrowserExecutables } from "../../core";
import type { PlaywrightBrowserSource } from "./playwright-browser";
import { playwrightArgv, windowlessArgv } from "./playwright-browser";

export interface BarePersistentChromiumLaunchOptions {
  /** Default `true`: the headless shell; `false` the headed binary. */
  headless?: boolean;
  /** Added to Playwright's own switches. */
  args?: string[];
  /** Playwright default switches to leave out (`["--enable-automation"]`). */
  ignoreDefaultArgs?: string[];
  /** As `launchPersistentChromium`'s `derive`: launch a binary derived from the install. */
  derive?: (executable: string) => Promise<string>;
  /** As `launchPersistentChromium`'s `startupWindow`: `false` starts with no window. Default `true`. */
  startupWindow?: boolean;
}

/** A launched bare Chromium: its one (persistent) context and how to end it. */
export interface BareChromium {
  context: BrowserContext;
  /** Close the browser (flushing the profile); resolves once it exited. */
  close(): Promise<void>;
}

/** How long a closed Chromium may take to quit (flushing its profile) before it is killed. */
const CLOSE_GRACE_MS = 20_000;

/** The switch that makes Chromium speak CDP over fds 3 (in) and 4 (out). */
const PIPE_SWITCH = "--remote-debugging-pipe";

export async function launchBarePersistentChromium(
  ready: Ready<PlaywrightBrowserSource>,
  userDataDir: string,
  opts: BarePersistentChromiumLaunchOptions,
): Promise<BareChromium> {
  const read = await readBrowserExecutables(ready.dir);
  if (!read.ok) {
    throw new Error(
      `${ready.dep.id} is no longer intact (${read.reason}) — reinstall it: ./equin deps install ${ready.dep.id}`,
    );
  }
  const { derive, startupWindow = true, ...launchOpts } = opts;
  const headless = launchOpts.headless ?? true;
  const installed = headless
    ? read.executables.headlessShell
    : read.executables.headed;
  const executablePath = derive ? await derive(installed) : installed;
  const { chromium } = await import("playwright");
  const argv = await playwrightArgv(chromium, userDataDir, {
    ...launchOpts,
    headless,
    executablePath,
  });
  if (!argv.includes(PIPE_SWITCH)) {
    throw new Error(
      `Playwright's Chromium argv no longer carries ${PIPE_SWITCH}: ${JSON.stringify(argv)}`,
    );
  }
  // node:child_process, as Playwright's own launch does in this process: the
  // pipe is a stream the transport reads for the browser's whole life, which
  // infra/spawn's capture-shaped calls do not offer.
  const child = spawn(
    executablePath,
    startupWindow ? argv : windowlessArgv(argv),
    { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"] },
  );
  const exited = new Promise<void>((resolve) => {
    child.once("exit", () => resolve());
  });
  const spawned = new Promise<void>((resolve, reject) => {
    child.once("spawn", resolve);
    child.once("error", reject);
  });
  await spawned;
  const toChromium = child.stdio[3] as Writable;
  const fromChromium = child.stdio[4] as Readable;

  let closed = false;
  const transport: {
    send(message: object): void;
    close(): void;
    onmessage?: (message: object) => void;
    onclose?: (reason?: string) => void;
  } = {
    send(message) {
      // Playwright's own pipe throws too: its call then rejects as closed.
      if (closed) throw new Error("the Chromium pipe is closed");
      toChromium.write(`${JSON.stringify(message)}\0`);
    },
    close() {
      closed = true;
      toChromium.end();
    },
  };
  // A pipe error is Chromium going away (EPIPE): its exit closes the
  // transport. Unlistened, the stream's error would be thrown at top level.
  const onPipeError = (err: Error) => {
    closed = true;
    console.error(`[playwright-browser] Chromium pipe: ${err.message}`);
  };
  toChromium.on("error", onPipeError);
  fromChromium.on("error", onPipeError);
  // Messages are NUL-terminated JSON; a chunk may hold several or part of one.
  let pending: Buffer[] = [];
  fromChromium.on("data", (chunk: Buffer) => {
    let start = 0;
    for (let end = chunk.indexOf(0); end >= 0; end = chunk.indexOf(0, start)) {
      pending.push(chunk.subarray(start, end));
      const text = Buffer.concat(pending).toString("utf8");
      pending = [];
      // One message per task, as Playwright's own pipe delivers them: a
      // reply's awaiter runs before the event behind it in the same chunk.
      // Once closed, nothing more is delivered: a reply's caller has been
      // told the connection ended, an event's handler would send on it.
      setImmediate(() => {
        if (!closed) transport.onmessage?.(JSON.parse(text) as object);
      });
      start = end + 1;
    }
    if (start < chunk.length) pending.push(chunk.subarray(start));
  });
  void exited.then(() => {
    closed = true;
    transport.onclose?.(
      `Chromium exited (${child.signalCode ?? `exit ${child.exitCode}`})`,
    );
  });

  try {
    const browser = await chromium.connectOverCDP(transport, {
      noDefaults: true,
    });
    const context = browser.contexts()[0];
    if (!context) throw new Error("the connected Chromium has no context");
    return {
      context,
      // Playwright's close only ends the connection: the browser is gone
      // once its process is.
      async close() {
        await browser.close();
        // Bound: a Chromium that never finishes quitting is killed, so the
        // caller's own exit (a host's SIGTERM path) cannot hang on it.
        const disarm = armAwakeDeadline(CLOSE_GRACE_MS, () => {
          console.error(
            `[playwright-browser] Chromium did not exit ${CLOSE_GRACE_MS / 1000} s after its pipe closed; killing it`,
          );
          child.kill("SIGKILL");
        });
        await exited;
        disarm();
      },
    };
  } catch (err) {
    child.kill("SIGKILL");
    throw err;
  }
}
