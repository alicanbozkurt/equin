/**
 * The pages the engine host holds — ONE persistent Chromium context, one
 * `Page` per remote tab key — and the socket attached to each.
 *
 * A socket attaches to one key (its first message, `attach`); while attached
 * the page is screencast to it and the socket's input is dispatched into the
 * page over CDP. Detached, the page lives on (a tab the app is not showing):
 * frozen after {@link FREEZE_AFTER_MS}, closed after {@link PAGE_ORPHAN_MS}.
 * Every lifetime here is a one-shot deadline reset on use — never a poll.
 */
import { existsSync } from "@plugins/packages/plugins/timed-fs/core";
import { extname, join } from "node:path";
import { copyFile, mkdtemp, rename, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import type { ServerWebSocket } from "bun";
import type {
  BrowserContext,
  CDPSession,
  Dialog,
  FileChooser,
  Page,
} from "playwright";
import { readyNow } from "@plugins/infra/plugins/deps/deps";
import { HOME_DIR } from "@plugins/infra/plugins/paths/plugins/data-root-layout/core";
import { backgroundOnlyChromium } from "./background-app";
import {
  launchBarePersistentChromium,
  type BareChromium,
} from "@plugins/infra/plugins/deps/plugins/playwright-browser/deps";
import { chromium } from "@plugins/infra/plugins/safe-fetch/plugins/browser-fetch/deps";
import {
  ClientMessageSchema,
  type ClientMessage,
  type EngineViewport,
  type HostEvent,
  type PageState,
} from "../core";
import {
  applySelect,
  ENGINE_BINDING,
  pageScript,
  readSelection,
  type PageReport,
} from "./page-script";
import { removeUploads, Upload, uploadsDirFor } from "./host-uploads";

/** A page no socket shows is closed after this (the app tab is gone, or long hidden). */
export const PAGE_ORPHAN_MS = 30 * 60_000;
/** The host exits this long after its last page and socket went. */
export const HOST_IDLE_MS = 30 * 60_000;
/**
 * A page no socket shows stops running JavaScript after this (`Debugger.pause`,
 * thawed on attach). Headless Chromium rasterizes on the CPU and a headless
 * page is always "visible", so a hidden tab that animates would otherwise burn
 * a core with nobody looking (see infra/mcp/browser's freezing).
 */
export const FREEZE_AFTER_MS = 60_000;
/** Frames are rendered at most at this device pixel ratio. */
const MAX_DPR = 2;
/** JPEG quality of a screencast frame. */
const FRAME_QUALITY = 70;
/**
 * A scrolling page streams at 1x until it has been still this long, then at
 * full scale again. Chromium's JPEG encode is what caps the frame rate, and
 * it grows with the frame's bytes: a text-dense page at 2x streamed at ~16 fps
 * (357 KB frames, Wikipedia, 2026-11-30; quality 70 → 40 barely moved it),
 * at 1x at 60 fps (131 KB). A restart costs a few ms and sends a fresh frame,
 * so the page is sharp again as soon as it stops.
 */
const SETTLE_MS = 200;
/** Past this many bytes queued on a socket, a frame is dropped rather than queued. */
const MAX_BUFFERED = 512 * 1024;

export interface SocketData {
  /**
   * `tab`: a viewed tab (`ENGINE_WS_PATH`, the wire in `core/protocol.ts`).
   * `hold`: a lease (`HOLD_PATH`) — it says nothing; its being open is the point.
   */
  role: "tab" | "hold";
  /** The key this socket attached to; `null` before its `attach`. */
  key: string | null;
  /** Messages are handled one at a time, in arrival order. */
  queue: Promise<void>;
  /** The upload whose bytes this socket's binary messages carry, while one is open. */
  upload: Upload | null;
  /**
   * The last queued message, while it is a wheel not dispatched yet: a wheel
   * arriving meanwhile adds its deltas to it instead of queueing behind it.
   */
  wheel: Extract<ClientMessage, { t: "wheel" }> | null;
}
export type ClientSocket = ServerWebSocket<SocketData>;

interface RemotePage {
  key: string;
  page: Page;
  cdp: CDPSession;
  client: ClientSocket | null;
  viewport: EngineViewport | null;
  /**
   * The newest frame held back while the socket is backpressured, sent (and
   * acked) once it drains — latest wins, so a stale frame never queues and
   * the last change is never lost.
   */
  held: { data: string; sessionId: number } | null;
  /**
   * The URL a navigation this host started is loading, until the main frame
   * commits a document — reported as the page's URL meanwhile (as Chrome's
   * omnibox shows the typed URL), so a fresh page never reports its initial
   * `about:blank`, which the app reads as "back to the start page".
   */
  pending: string | null;
  loading: boolean;
  title: string;
  favicon: string | null;
  lastState: string;
  /** A dialog the page is blocked on, until the client answers. */
  dialog: Dialog | null;
  /** The file chooser the page opened, until the client answers with `files`. */
  chooser: { chooser: FileChooser; multiple: boolean; accept: string } | null;
  /** Where this page's uploaded files are kept; minted on its first upload. */
  uploadsDir: string | null;
  frozen: boolean;
  /** Whether the page is visible: emulating focus, while a socket views it (`setViewed`). */
  viewed: boolean;
  orphanTimer: ReturnType<typeof setTimeout> | null;
  freezeTimer: ReturnType<typeof setTimeout> | null;
  /** Whether the page is scrolling, so frames stream at 1x (`markMoving`). */
  moving: boolean;
  /** Ends `moving` once the page has been still for `SETTLE_MS`. */
  settleTimer: ReturnType<typeof setTimeout> | null;
  /** The scroll offset (CSS px) of the last frame: a change is a scroll. */
  scrolledTo: { x: number; y: number } | null;
  /** Screencast restarts, one at a time, each at the size current when it runs. */
  cast: Promise<void>;
}

const pages = new Map<string, RemotePage>();
const byPage = new Map<Page, RemotePage>();
const sockets = new Set<ClientSocket>();
/** Open leases (`HOLD_PATH`): while any is, the host stays up with its browser started. */
const holders = new Set<ClientSocket>();
/** Pages this host is creating itself — `context.on("page")` must not adopt them as popups. */
const ownPages = new WeakSet<Page>();
const pendingOwn = new Set<Promise<Page>>();
/** The page the user last sent input to: the opener of a `noopener` popup. */
let lastInput: RemotePage | null = null;

let context: Promise<BrowserContext> | null = null;
/** Set by {@link closeAll}: the host is going, a held browser is not restarted. */
let exiting = false;
let hooks: {
  onChange: () => void;
  onIdle: () => void;
  profileDir: string;
} | null = null;
let hostIdle: ReturnType<typeof setTimeout> | null = null;
let hostIdleAt: Date | null = null;

export function wirePages(h: NonNullable<typeof hooks>): void {
  hooks = h;
  armHostIdle();
}

export function pagesSnapshot(): {
  pages: number;
  sockets: number;
  holders: number;
  idleExitAt: string | null;
} {
  return {
    pages: pages.size,
    sockets: sockets.size,
    holders: holders.size,
    idleExitAt: hostIdleAt?.toISOString() ?? null,
  };
}

function changed(): void {
  hooks?.onChange();
}

function armHostIdle(): void {
  if (hostIdle) clearTimeout(hostIdle);
  hostIdle = null;
  hostIdleAt = null;
  if (pages.size > 0 || sockets.size > 0 || holders.size > 0) return;
  hostIdleAt = new Date(Date.now() + HOST_IDLE_MS);
  hostIdle = setTimeout(() => hooks?.onIdle(), HOST_IDLE_MS);
}

function send(ws: ClientSocket | null, event: HostEvent): void {
  if (!ws) return;
  ws.send(JSON.stringify(event));
}

function errorOf(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

// ── The browser ──────────────────────────────────────────────────────────

async function getContext(): Promise<BrowserContext> {
  context ??= launch();
  try {
    return await context;
  } catch (err) {
    context = null;
    throw err;
  }
}

const LAUNCH_ARGS = [
  "--no-first-run",
  "--no-default-browser-check",
  "--disable-sync",
  "--disable-component-update",
  // Every page renders at the highest scale a client gets (a retina canvas):
  // a headless screencast captures what the compositor draws, so a CDP
  // deviceScaleFactor alone came out 1x (blurry), and the `viewport` override
  // that forced device pixels pinned the captured region to the document's
  // top — scrolled-to content was never drawn. A 1x client gets the same
  // frames scaled down by the screencast's maxWidth/maxHeight.
  `--force-device-scale-factor=${MAX_DPR}`,
  // A person browses here, not a script: no `navigator.webdriver` (Blink's
  // AutomationControlled feature), which reCAPTCHA scores as a bot — an
  // endless run of challenges however many are answered.
  "--disable-blink-features=AutomationControlled",
];

/**
 * macOS runs Chromium HEADED, as a background-only app (`background-app.ts`):
 * the GPU draws its pages and sites see the browser they expect, not the
 * headless shell bot checks flag. Nobody looks at its windows — the app's
 * canvas shows their pages — and none is ever drawn on the user's screen:
 * Chromium starts windowless, its ONE window is created minimized (the
 * anchor's, `openAnchor`), and every page opens into it as a background tab
 * (`newOwnPage`). A window shown, then minimized, plays the macOS minimize
 * animation on the user's desktop; an off-screen position does not hide one
 * (macOS clamps a window opened at -20000 back onto a display), and Mission
 * Control lays out every window that is not minimized. A tab of it the host
 * makes visible (`setViewed`: focus emulation, while a socket views it) paints
 * and screencasts at full rate, front tab or not; the flags below keep the
 * minimized window itself from being throttled. Every other tab is hidden.
 * Elsewhere (Linux: no display) Chromium stays the headless shell.
 */
const HEADED = process.platform === "darwin";
/** Where a window is placed (macOS clamps it onto a display). */
const OFFSCREEN = -20_000;
const WINDOW = { width: 2560, height: 1600 };
const HEADED_ARGS = [
  "--disable-backgrounding-occluded-windows",
  "--disable-renderer-backgrounding",
  "--disable-background-timer-throttling",
];

async function launch(): Promise<BrowserContext> {
  if (!hooks) throw new Error("[browser-engine] wirePages() first");
  // The backend made sure of the install before launching this host; reaching
  // here without it is a dependency removed since — say so.
  const installed = await readyNow(chromium);
  if (installed.kind !== "ready") {
    throw new Error(
      `Chromium is not installed (${installed.kind}). Run \`./equin deps install chromium\`.`,
    );
  }
  // Bare: Playwright emulates focus on none of its pages, so a page is
  // visible (painting, compositing) only while a socket views it
  // (`setViewed`) — Playwright's own launch kept every page visible for good.
  const options = {
    headless: !HEADED,
    args: HEADED ? [...LAUNCH_ARGS, ...HEADED_ARGS] : LAUNCH_ARGS,
    ...(HEADED ? { derive: backgroundOnlyChromium, startupWindow: false } : {}),
    // Playwright's default: the automation infobar and `navigator.webdriver`.
    ignoreDefaultArgs: ["--enable-automation"],
  };
  let bare = await launchBarePersistentChromium(
    installed.ready,
    hooks.profileDir,
    options,
  );
  if (!HEADED) {
    // The headless shell announces itself as `HeadlessChrome`, which sites
    // refuse or degrade. Relaunch as the Chrome it is (same version).
    const probe = bare.context.pages()[0] ?? (await bare.context.newPage());
    const ua = await probe.evaluate(() => navigator.userAgent);
    if (ua.includes("HeadlessChrome")) {
      await bare.close();
      bare = await launchBarePersistentChromium(
        installed.ready,
        hooks.profileDir,
        {
          ...options,
          args: [
            ...options.args,
            `--user-agent=${ua.replace("HeadlessChrome", "Chrome")}`,
          ],
        },
      );
    }
  }
  const ctx = bare.context;
  bareChromiums.set(ctx, bare);
  const browser = ctx.browser();
  if (!browser) throw new Error("[browser-engine] the context has no browser");
  const session = await browser.newBrowserCDPSession();
  browserSessions.set(ctx, session);
  await wireDownloads(session);
  // The anchor: a blank page that is nobody's tab, holding open the window
  // every page opens into. Headless, the launch's own blank page is it.
  const anchor = HEADED ? await openAnchor(ctx, session) : ctx.pages()[0];
  if (!anchor) throw new Error("[browser-engine] the launch opened no page");
  for (const p of ctx.pages()) if (p !== anchor) await p.close();

  await ctx.exposeBinding(ENGINE_BINDING, ({ page }, report: PageReport) => {
    const rp = byPage.get(page);
    if (rp) onReport(rp, report);
  });
  await ctx.addInitScript(pageScript);
  ctx.on("page", (page) => {
    void adoptPopup(page).catch(ignoreGone(page));
  });
  ctx.on("close", () => {
    // Chromium crashed or was closed: every page went with it.
    context = null;
    for (const rp of [...pages.values()]) forget(rp, "the browser closed");
    // Held, the browser is started again now rather than on the next tab —
    // unless the host is exiting.
    if (holders.size > 0 && !exiting) warmBrowser();
  });
  return ctx;
}

/** Close every page and the browser (persisting the profile). */
export async function closeAll(): Promise<void> {
  exiting = true;
  const ctx = context;
  context = null;
  for (const ws of sockets) ws.close(1001, "browser engine exiting");
  for (const ws of holders) ws.close(1001, "browser engine exiting");
  if (!ctx) return;
  const bare = bareChromiums.get(await ctx);
  if (!bare)
    throw new Error("[browser-engine] a context this host did not launch");
  await bare.close();
  if (downloadsStaging)
    await rm(downloadsStaging, { recursive: true, force: true });
}

/** Where Chromium writes downloads before they are moved to ~/Downloads. */
let downloadsStaging: string | null = null;

// ── Pages ────────────────────────────────────────────────────────────────

/**
 * The anchor's window, created minimized — never drawn on screen. A window
 * larger than the display comes out maximized instead (measured 2026-11-23);
 * this one is clamped to the display's height and stays minimized.
 */
async function openAnchor(
  ctx: BrowserContext,
  session: CDPSession,
): Promise<Page> {
  const opened = session
    .send("Target.createTarget", {
      url: "about:blank",
      newWindow: true,
      windowState: "minimized",
      left: OFFSCREEN,
      top: OFFSCREEN,
      ...WINDOW,
    })
    .then((r) => r.targetId);
  return await pageOf(ctx, opened);
}

/** Each context's launched Chromium, which `closeAll` closes. */
const bareChromiums = new WeakMap<BrowserContext, BareChromium>();
/** Each context's browser-level CDP session, which opens pages (`newOwnPage`). */
const browserSessions = new WeakMap<BrowserContext, CDPSession>();

async function targetIdOf(ctx: BrowserContext, page: Page): Promise<string> {
  const cdp = await ctx.newCDPSession(page);
  try {
    return (await cdp.send("Target.getTargetInfo")).targetInfo.targetId;
  } finally {
    await cdp.detach();
  }
}

/**
 * Open a page as a BACKGROUND tab of the anchor's window. Playwright's
 * `newPage` opens a foreground tab, and a foreground tab restores its
 * minimized window onto the screen (measured 2026-11-23: the window goes
 * minimized → normal), which `hideWindow` then minimized again — a restore
 * and a minimize animation on the user's desktop per opened link. A
 * background tab leaves the window minimized and still screencasts.
 */
async function openBackgroundPage(ctx: BrowserContext): Promise<Page> {
  const session = browserSessions.get(ctx);
  if (!session) throw new Error("[browser-engine] no browser session");
  const opened = session
    .send("Target.createTarget", { url: "about:blank", background: true })
    .then((r) => r.targetId);
  return await pageOf(ctx, opened);
}

/**
 * The page of a target being created. Call in the same tick as the create:
 * its page event can fire before createTarget answers.
 */
async function pageOf(
  ctx: BrowserContext,
  targetId: Promise<string>,
): Promise<Page> {
  const created = ctx.waitForEvent("page", {
    predicate: async (p) => (await targetIdOf(ctx, p)) === (await targetId),
  });
  const [, page] = await Promise.all([targetId, created]);
  return page;
}

async function newOwnPage(ctx: BrowserContext): Promise<Page> {
  const created = openBackgroundPage(ctx).then((p) => {
    ownPages.add(p);
    return p;
  });
  pendingOwn.add(created);
  try {
    return await created;
  } finally {
    pendingOwn.delete(created);
  }
}

/**
 * Size the page's window and minimize it, so it is in no window overview
 * (Mission Control, App Exposé's main row). A no-op for the host's own pages
 * (their window was born minimized); for what a page shows itself (a popup's
 * window, a `target=_blank` foreground tab) it plays the minimize animation.
 * Bounds can only be set on a normal window, hence the order.
 */
async function hideWindow(cdp: CDPSession): Promise<void> {
  const { windowId, bounds } = await cdp.send("Browser.getWindowForTarget");
  if (bounds.windowState === "minimized") return;
  await cdp.send("Browser.setWindowBounds", {
    windowId,
    bounds: { windowState: "normal" },
  });
  await cdp.send("Browser.setWindowBounds", {
    windowId,
    bounds: { left: OFFSCREEN, top: OFFSCREEN, ...WINDOW },
  });
  await cdp.send("Browser.setWindowBounds", {
    windowId,
    bounds: { windowState: "minimized" },
  });
}

async function register(key: string, page: Page): Promise<RemotePage> {
  const ctx = await getContext();
  const cdp = await ctx.newCDPSession(page);
  const rp: RemotePage = {
    key,
    page,
    cdp,
    client: null,
    viewport: null,
    held: null,
    pending: null,
    loading: false,
    title: "",
    favicon: null,
    lastState: "",
    dialog: null,
    chooser: null,
    uploadsDir: null,
    frozen: false,
    viewed: false,
    orphanTimer: null,
    freezeTimer: null,
    moving: false,
    settleTimer: null,
    scrolledTo: null,
    cast: Promise.resolve(),
  };
  pages.set(key, rp);
  byPage.set(page, rp);
  wirePage(rp);
  await cdp.send("Page.enable");
  if (HEADED) await hideWindow(cdp);
  armHostIdle();
  changed();
  return rp;
}

function wirePage(rp: RemotePage): void {
  const { page, cdp } = rp;
  cdp.on("Page.screencastFrame", (frame) => {
    const { scrollOffsetX: x, scrollOffsetY: y } = frame.metadata;
    const was = rp.scrolledTo;
    rp.scrolledTo = { x, y };
    // Keys, a scrollbar drag, a smooth-scroll animation: no wheel says so.
    if (was && (was.x !== x || was.y !== y)) markMoving(rp);
    onFrame(rp, frame.data, frame.sessionId);
  });
  cdp.on("Page.frameStartedLoading", ({ frameId }) => {
    if (frameId !== mainFrameId(rp)) return;
    rp.loading = true;
    refresh(rp);
  });
  cdp.on("Page.frameStoppedLoading", ({ frameId }) => {
    if (frameId !== mainFrameId(rp)) return;
    rp.loading = false;
    refresh(rp);
  });
  page.on("framenavigated", (frame) => {
    if (frame !== page.mainFrame()) return;
    if (frame.url() !== "about:blank") rp.pending = null;
    // A new document: its title and icon come with its own report.
    rp.title = "";
    rp.favicon = null;
    refresh(rp);
  });
  page.on("domcontentloaded", () => refresh(rp));
  page.on("load", () => refresh(rp));
  page.on("dialog", (dialog) => {
    rp.dialog = dialog;
    sendDialog(rp);
  });
  // Listening is what makes Playwright intercept the chooser: the native
  // dialog would open in the off-screen window, where nobody can answer it.
  page.on("filechooser", (chooser) => {
    void onFileChooser(rp, chooser).catch(ignoreGone(page));
  });
  page.on("close", () => forget(rp, "the page closed"));
}

/** Playwright's main frame id, read from the CDP frame tree once known. */
const mainFrameIds = new WeakMap<RemotePage, string>();
function mainFrameId(rp: RemotePage): string | undefined {
  return mainFrameIds.get(rp);
}
async function loadMainFrameId(rp: RemotePage): Promise<void> {
  const { frameTree } = await rp.cdp.send("Page.getFrameTree");
  mainFrameIds.set(rp, frameTree.frame.id);
}

function forget(rp: RemotePage, why: string): void {
  if (pages.get(rp.key) !== rp) return;
  pages.delete(rp.key);
  byPage.delete(rp.page);
  if (rp.orphanTimer) clearTimeout(rp.orphanTimer);
  if (rp.freezeTimer) clearTimeout(rp.freezeTimer);
  stopMoving(rp);
  if (lastInput === rp) lastInput = null;
  if (rp.uploadsDir !== null) void removeUploads(rp.uploadsDir);
  if (rp.client) {
    rp.client.close(1000, why);
    rp.client = null;
  }
  armHostIdle();
  changed();
}

async function adoptPopup(page: Page): Promise<void> {
  // A page this host is opening itself fires `page` too, before `newPage`
  // resolves: wait for those, then it is ours or a popup.
  await Promise.allSettled([...pendingOwn]);
  if (ownPages.has(page) || byPage.has(page)) return;
  const openerPage = await page.opener();
  // `target=_blank` is `noopener` by default: no opener to name, so the page
  // the user last clicked in is the one that opened it.
  const opener = (openerPage && byPage.get(openerPage)) ?? lastInput;
  const rp = await register(crypto.randomUUID(), page);
  await loadMainFrameId(rp);
  armOrphan(rp);
  send(opener?.client ?? null, { t: "popup", key: rp.key, url: page.url() });
}

/**
 * A new tab a page asked for (`page-script.ts`'s `open`: a `target=_blank`
 * link, a `noopener` `window.open`), opened by the host as a background tab
 * of the minimized window — never by Chromium, whose page-opened tabs and
 * windows always show their window. Announced as a popup of the page.
 */
async function openForPage(
  opener: RemotePage,
  open: Extract<PageReport, { kind: "open" }>,
): Promise<void> {
  const ctx = await getContext();
  const rp = await register(crypto.randomUUID(), await newOwnPage(ctx));
  await loadMainFrameId(rp);
  armOrphan(rp);
  navigate(rp, open.url, {
    referrer: open.referrer,
    referrerPolicy: open.referrerPolicy,
  });
  send(opener.client, { t: "popup", key: rp.key, url: open.url });
}

// ── State ────────────────────────────────────────────────────────────────

function onReport(rp: RemotePage, report: PageReport): void {
  switch (report.kind) {
    case "cursor":
      send(rp.client, { t: "cursor", value: report.value });
      return;
    case "meta":
      rp.title = report.title;
      rp.favicon = report.favicon;
      refresh(rp);
      return;
    case "open":
      void openForPage(rp, report).catch((err: unknown) => {
        send(rp.client, {
          t: "error",
          message: `Opening ${report.url} failed: ${errorOf(err)}`,
        });
      });
      return;
    case "select":
      send(rp.client, {
        t: "select",
        options: report.options,
        rect: report.rect,
      });
      return;
  }
}

function defaultFavicon(url: string): string | null {
  try {
    const u = new URL(url);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    return `${u.origin}/favicon.ico`;
  } catch (err) {
    if (err instanceof TypeError) return null;
    throw err;
  }
}

async function readState(rp: RemotePage): Promise<PageState> {
  const { currentIndex, entries } = await rp.cdp.send(
    "Page.getNavigationHistory",
  );
  const url = rp.pending ?? rp.page.url();
  return {
    url: url === "about:blank" ? "" : url,
    title: rp.title,
    faviconUrl: rp.favicon ?? defaultFavicon(url),
    loading: rp.loading,
    canGoBack: currentIndex > 0,
    canGoForward: currentIndex < entries.length - 1,
  };
}

/** CDP's answer on a session whose page is going away. */
function isDetached(err: unknown): boolean {
  return (
    err instanceof Error &&
    /Not attached to an active page|Target closed|Session closed/.test(
      err.message,
    )
  );
}

/**
 * The rejection handler for page work started from an event: a page that
 * closed (or a CDP session detached) mid-way is the expected race and ends
 * quietly; anything else is rethrown — an unhandled rejection that takes the
 * host down loudly (the backend sees it `died` and relaunches it).
 */
function ignoreGone(page: Page): (err: unknown) => void {
  return (err) => {
    if (page.isClosed() || isDetached(err)) return;
    throw err;
  };
}

/** {@link pushState} from an event handler: a failure is logged, never unhandled. */
function refresh(rp: RemotePage): void {
  void pushState(rp).catch(ignoreGone(rp.page));
}

/** Send the page's state to its socket when it changed (or always, `force`). */
async function pushState(rp: RemotePage, force = false): Promise<void> {
  if (!rp.client || rp.page.isClosed()) return;
  let state: PageState;
  try {
    state = await readState(rp);
  } catch (err) {
    // The page closed mid-read (its `close` event may not have fired yet):
    // its close handler says so to the client.
    if (rp.page.isClosed() || isDetached(err)) return;
    throw err;
  }
  const key = JSON.stringify(state);
  if (!force && key === rp.lastState) return;
  rp.lastState = key;
  send(rp.client, { t: "state", state });
}

function sendDialog(rp: RemotePage): void {
  const d = rp.dialog;
  if (!d) return;
  send(rp.client, {
    t: "dialog",
    type: d.type() as "alert" | "confirm" | "prompt" | "beforeunload",
    message: d.message(),
    defaultValue: d.defaultValue(),
  });
}

async function onFileChooser(
  rp: RemotePage,
  chooser: FileChooser,
): Promise<void> {
  const accept = (await chooser.element().getAttribute("accept")) ?? "";
  // The newest wins: the page asked again (a second click).
  rp.chooser = { chooser, multiple: chooser.isMultiple(), accept };
  sendChooser(rp);
}

function sendChooser(rp: RemotePage): void {
  const c = rp.chooser;
  if (!c) return;
  send(rp.client, { t: "fileChooser", multiple: c.multiple, accept: c.accept });
}

/** Answer the pending chooser with the files the client is about to stream. */
async function startUpload(
  ws: ClientSocket,
  rp: RemotePage,
  files: Extract<ClientMessage, { t: "files" }>["files"],
): Promise<void> {
  const pending = rp.chooser;
  if (!pending) throw new Error("the page has no file chooser open");
  if (ws.data.upload) throw new Error("an upload is already in progress");
  rp.chooser = null;
  if (files.length === 0) return;
  if (!pending.multiple && files.length > 1) {
    throw new Error("the page takes one file");
  }
  rp.uploadsDir ??= uploadsDirFor();
  const upload = await Upload.start(pending.chooser, files, rp.uploadsDir);
  send(ws, { t: "upload", ...upload.progress });
  if (!upload.done) ws.data.upload = upload;
}

/** One chunk of the open upload; acked with its progress (the client's flow control). */
async function onUploadChunk(
  ws: ClientSocket,
  chunk: Uint8Array,
): Promise<void> {
  const upload = ws.data.upload;
  if (!upload) throw new Error("binary client message with no upload open");
  try {
    await upload.write(chunk);
  } catch (err) {
    ws.data.upload = null;
    await upload.abort();
    throw err;
  }
  if (upload.done) ws.data.upload = null;
  send(ws, { t: "upload", ...upload.progress });
}

/** A free `~/Downloads/<name>` — `name (1).ext`, `name (2).ext`, … when taken. */
function downloadPath(name: string): string {
  const dir = join(HOME_DIR, "Downloads");
  const ext = extname(name);
  const stem = name.slice(0, name.length - ext.length) || "download";
  let path = join(dir, name || "download");
  for (let i = 1; existsSync(path); i++)
    path = join(dir, `${stem} (${i})${ext}`);
  return path;
}

/**
 * Downloads are the browser's own (a bare launch: Playwright handles none):
 * each is written under a staging dir by its guid, then moved to a free
 * `~/Downloads/<name>` and announced to the page it started in.
 */
async function wireDownloads(session: CDPSession): Promise<void> {
  const staging = await mkdtemp(join(tmpdir(), "browser-engine-downloads-"));
  downloadsStaging = staging;
  const started = new Map<
    string,
    { page: Promise<DownloadPage>; name: string }
  >();
  session.on(
    "Browser.downloadWillBegin",
    ({ guid, frameId, suggestedFilename }) => {
      const page = pageOfFrame(frameId).then(
        (rp): DownloadPage => ({ kind: rp ? "page" : "none", rp }),
        (err: unknown): DownloadPage => ({
          kind: "unread",
          error: errorOf(err),
        }),
      );
      started.set(guid, { page, name: suggestedFilename });
    },
  );
  session.on("Browser.downloadProgress", ({ guid, state, filePath }) => {
    if (state === "inProgress") return;
    const download = started.get(guid);
    started.delete(guid);
    if (!download) {
      console.error(`[browser-engine] download ${guid} ended, never begun`);
      return;
    }
    if (state === "canceled") return;
    const saved = filePath
      ? saveDownload(filePath, download.name)
      : Promise.reject(new Error("Chromium reported no file"));
    void Promise.all([
      download.page,
      saved.then(
        (path): HostEvent => ({
          t: "download",
          name: path.slice(path.lastIndexOf("/") + 1),
          path,
        }),
        (err: unknown): HostEvent => ({
          t: "error",
          message: `Download failed: ${errorOf(err)}`,
        }),
      ),
    ]).then(([page, event]) => {
      if (event.t === "error")
        console.error(`[browser-engine] ${event.message}`);
      if (page.kind === "unread") {
        console.error(
          `[browser-engine] download ${guid}: its page could not be read (${page.error}); not announced`,
        );
        return;
      }
      // No page: it closed meanwhile, or the frame is no tab's — the file
      // is in ~/Downloads, there is nobody to tell.
      send(page.rp?.client ?? null, event);
    });
  });
  await session.send("Browser.setDownloadBehavior", {
    behavior: "allowAndName",
    downloadPath: staging,
    eventsEnabled: true,
  });
}

/** Which page a download started in, looked up when it begins. */
type DownloadPage =
  | { kind: "page" | "none"; rp: RemotePage | undefined }
  | { kind: "unread"; error: string };

/** The page `frameId` is a frame of (an iframe's included), read when a download begins. */
async function pageOfFrame(frameId: string): Promise<RemotePage | undefined> {
  for (const rp of pages.values()) if (mainFrameId(rp) === frameId) return rp;
  type Tree = { frame: { id: string }; childFrames?: Tree[] };
  const holds = (tree: Tree): boolean =>
    tree.frame.id === frameId || (tree.childFrames ?? []).some(holds);
  for (const rp of [...pages.values()]) {
    if (rp.page.isClosed()) continue;
    const { frameTree } = await rp.cdp
      .send("Page.getFrameTree")
      .catch(ignoreGone(rp.page))
      .then((r) => r ?? { frameTree: null });
    if (frameTree && holds(frameTree)) return rp;
  }
  return undefined;
}

async function saveDownload(staged: string, name: string): Promise<string> {
  const path = downloadPath(name);
  try {
    await rename(staged, path);
  } catch (err) {
    // The staging dir is on another volume than ~/Downloads.
    if (!(err instanceof Error && "code" in err && err.code === "EXDEV")) {
      throw err;
    }
    await copyFile(staged, path);
    await rm(staged);
  }
  return path;
}

// ── Screencast ───────────────────────────────────────────────────────────

function ack(rp: RemotePage, sessionId: number): void {
  // A page closing mid-frame has nobody to ack to.
  void rp.cdp
    .send("Page.screencastFrameAck", { sessionId })
    .catch(ignoreGone(rp.page));
}

function onFrame(rp: RemotePage, data: string, sessionId: number): void {
  const ws = rp.client;
  if (!ws) {
    ack(rp, sessionId);
    return;
  }
  // A frame that would queue behind others is stale by the time it lands:
  // hold it unacked (Chromium sends no other until the ack), and send it once
  // the socket drained (the `drain` handler).
  if (ws.getBufferedAmount() > MAX_BUFFERED) {
    rp.held = { data, sessionId };
    return;
  }
  sendFrame(rp, ws, data, sessionId);
}

function sendFrame(
  rp: RemotePage,
  ws: ClientSocket,
  data: string,
  sessionId: number,
): void {
  const sent = ws.send(Buffer.from(data, "base64"));
  if (sent === 0) {
    // Dropped (the socket is closing): nothing more to send it.
    return;
  }
  // Sent, or queued under backpressure (-1): either way it is on its way;
  // the next frame is held by the check above until the queue drains.
  ack(rp, sessionId);
}

/** The socket drained: send the frame held back, which acks it. */
export function onDrain(ws: ClientSocket): void {
  const rp = ws.data.key ? pages.get(ws.data.key) : undefined;
  if (!rp || rp.client !== ws || rp.held === null) return;
  if (ws.getBufferedAmount() > MAX_BUFFERED) return;
  const { data, sessionId } = rp.held;
  rp.held = null;
  sendFrame(rp, ws, data, sessionId);
}

async function applyViewport(rp: RemotePage, v: EngineViewport): Promise<void> {
  const dpr = Math.min(v.dpr, MAX_DPR);
  rp.viewport = { ...v, dpr };
  await rp.cdp.send("Emulation.setDeviceMetricsOverride", {
    width: v.width,
    height: v.height,
    // 0 = the window's own scale: the launch's forced MAX_DPR (see LAUNCH_ARGS).
    deviceScaleFactor: 0,
    mobile: false,
  });
  // The frame size follows the viewport: restart at the new size.
  await restartCast(rp);
}

/**
 * Restart the screencast at the size the page wants now: its viewport at the
 * client's scale, or at 1x while it scrolls. Restarts run in order and each
 * reads the state when it runs, so the last one always wins.
 */
function restartCast(rp: RemotePage): Promise<void> {
  const run = async () => {
    const v = rp.viewport;
    if (!rp.client || !v || rp.page.isClosed()) return;
    const scale = rp.moving ? 1 : v.dpr;
    await rp.cdp.send("Page.stopScreencast");
    await rp.cdp.send("Page.startScreencast", {
      format: "jpeg",
      quality: FRAME_QUALITY,
      maxWidth: Math.round(v.width * scale),
      maxHeight: Math.round(v.height * scale),
      everyNthFrame: 1,
    });
  };
  // A failed restart is its caller's to report; the next still runs.
  const next = rp.cast.then(run, run);
  rp.cast = next;
  return next;
}

/** The page scrolls: stream at 1x until it has been still for `SETTLE_MS`. */
function markMoving(rp: RemotePage): void {
  const v = rp.viewport;
  if (!rp.client || !v || v.dpr <= 1) return;
  if (rp.settleTimer) clearTimeout(rp.settleTimer);
  rp.settleTimer = setTimeout(() => {
    rp.settleTimer = null;
    rp.moving = false;
    void restartCast(rp).catch(ignoreGone(rp.page));
  }, SETTLE_MS);
  if (rp.moving) return;
  rp.moving = true;
  void restartCast(rp).catch(ignoreGone(rp.page));
}

/** No one views the page (or it is gone): no scroll in progress. */
function stopMoving(rp: RemotePage): void {
  if (rp.settleTimer) clearTimeout(rp.settleTimer);
  rp.settleTimer = null;
  rp.moving = false;
  rp.scrolledTo = null;
}

// ── Visibility / freezing / orphan close ─────────────────────────────────

/**
 * A page is visible only while a socket views it. Focus emulation is what
 * makes it so: Chromium counts the emulating session as a capturer of the
 * page, which keeps it visible — painting, compositing and screencasting at
 * full rate — though it is a background tab of a minimized window. Unviewed,
 * it is `hidden` like any background tab: no frames, no compositor work
 * (measured 2026-11-29: four animated background tabs, GPU process 45% → 0,
 * their renderers 52% → 0.1). Its JavaScript still runs until `setFrozen`.
 * Viewed, it also believes it has focus (caret, :focus, focus events),
 * whichever tab the user looks at.
 */
async function setViewed(rp: RemotePage, viewed: boolean): Promise<void> {
  if (rp.viewed === viewed || rp.page.isClosed()) return;
  rp.viewed = viewed;
  await rp.cdp.send("Emulation.setFocusEmulationEnabled", { enabled: viewed });
}

function clearPageTimers(rp: RemotePage): void {
  if (rp.orphanTimer) clearTimeout(rp.orphanTimer);
  if (rp.freezeTimer) clearTimeout(rp.freezeTimer);
  rp.orphanTimer = null;
  rp.freezeTimer = null;
}

function armOrphan(rp: RemotePage): void {
  clearPageTimers(rp);
  rp.orphanTimer = setTimeout(() => {
    void rp.page.close({ runBeforeUnload: false }).catch(ignoreGone(rp.page));
  }, PAGE_ORPHAN_MS);
  rp.freezeTimer = setTimeout(() => {
    void setFrozen(rp, true).catch(ignoreGone(rp.page));
  }, FREEZE_AFTER_MS);
}

async function setFrozen(rp: RemotePage, frozen: boolean): Promise<void> {
  if (rp.frozen === frozen || rp.page.isClosed()) return;
  rp.frozen = frozen;
  if (frozen) {
    await rp.cdp.send("Debugger.enable");
    await rp.cdp.send("Debugger.pause");
  } else {
    await rp.cdp.send("Debugger.disable");
  }
}

// ── Sockets ──────────────────────────────────────────────────────────────

/**
 * Start the browser ahead of any tab (a lease is open). A launch that fails
 * ends every lease with 1011 and the reason, so the holder reports it rather
 * than holding a host with no browser; the next tab's attach launches again.
 */
function warmBrowser(): void {
  getContext().catch((err: unknown) => {
    const reason = `Chromium did not start: ${errorOf(err)}`.slice(0, 120);
    for (const ws of holders) ws.close(1011, reason);
  });
}

export function onOpen(ws: ClientSocket): void {
  if (ws.data.role === "hold") {
    holders.add(ws);
    warmBrowser();
    armHostIdle();
    changed();
    return;
  }
  sockets.add(ws);
  armHostIdle();
  changed();
}

export function onClose(ws: ClientSocket): void {
  if (ws.data.role === "hold") {
    holders.delete(ws);
    armHostIdle();
    changed();
    return;
  }
  sockets.delete(ws);
  const upload = ws.data.upload;
  ws.data.upload = null;
  if (upload) void upload.abort();
  const rp = ws.data.key ? pages.get(ws.data.key) : undefined;
  if (rp && rp.client === ws) {
    rp.client = null;
    rp.held = null;
    stopMoving(rp);
    if (!rp.page.isClosed()) {
      void rp.cdp.send("Page.stopScreencast").catch(ignoreGone(rp.page));
      void setViewed(rp, false).catch(ignoreGone(rp.page));
      armOrphan(rp);
    }
  }
  armHostIdle();
  changed();
}

export function onMessage(ws: ClientSocket, raw: string | Buffer): void {
  if (ws.data.role === "hold") {
    ws.close(1008, "a lease sends nothing");
    return;
  }
  if (typeof raw !== "string") {
    ws.data.wheel = null;
    enqueue(ws, async () => {
      try {
        await onUploadChunk(ws, raw);
      } catch (err) {
        console.error("[browser-engine] upload failed:", err);
        send(ws, { t: "error", message: `Upload failed: ${errorOf(err)}` });
      }
    });
    return;
  }
  let msg: ClientMessage;
  try {
    msg = ClientMessageSchema.parse(JSON.parse(raw));
  } catch (err) {
    ws.data.wheel = null;
    enqueue(ws, () => {
      send(ws, { t: "error", message: `Bad message: ${errorOf(err)}` });
      ws.close(1008, "bad message");
      return Promise.resolve();
    });
    return;
  }
  if (msg.t === "wheel") {
    // Chromium answers a dispatched wheel only once the renderer handled it
    // (about a frame), while a trackpad sends one every ~8 ms: dispatched one
    // by one they queue up and the page scrolls further and further behind
    // the finger (measured: 120 wheels took 1.4 s to get through). A wheel
    // arriving while the last queued one still waits folds into it, so the
    // scroll keeps Chromium's pace and no distance is lost.
    const tail = ws.data.wheel;
    if (tail && tail.modifiers === msg.modifiers) {
      tail.x = msg.x;
      tail.y = msg.y;
      tail.deltaX += msg.deltaX;
      tail.deltaY += msg.deltaY;
      return;
    }
    const wheel = msg;
    ws.data.wheel = wheel;
    enqueue(ws, () => {
      // Dispatching now: a later wheel starts the next one.
      if (ws.data.wheel === wheel) ws.data.wheel = null;
      return handleReported(ws, wheel);
    });
    return;
  }
  // Anything else is ordered after the queued wheel: nothing folds past it.
  ws.data.wheel = null;
  enqueue(ws, () => handleReported(ws, msg));
}

/** A socket's messages run one at a time, in arrival order. */
function enqueue(ws: ClientSocket, run: () => Promise<void>): void {
  ws.data.queue = ws.data.queue.then(async () => {
    if (ws.readyState !== WebSocket.OPEN) return;
    await run();
  });
}

async function handleReported(
  ws: ClientSocket,
  msg: ClientMessage,
): Promise<void> {
  try {
    await handle(ws, msg);
  } catch (err) {
    console.error(`[browser-engine] ${msg.t} failed:`, err);
    send(ws, { t: "error", message: `${msg.t}: ${errorOf(err)}` });
  }
}

async function attach(
  ws: ClientSocket,
  msg: Extract<ClientMessage, { t: "attach" }>,
): Promise<void> {
  if (ws.data.key !== null) throw new Error("already attached");
  ws.data.key = msg.key;
  let rp = pages.get(msg.key);
  let fresh = false;
  if (!rp) {
    const ctx = await getContext();
    rp = await register(msg.key, await newOwnPage(ctx));
    await loadMainFrameId(rp);
    fresh = true;
  }
  // One socket per page: a newer attach (a reload, another window) wins.
  if (rp.client && rp.client !== ws) {
    send(rp.client, { t: "displaced" });
    rp.client.close(4000, "attached elsewhere");
  }
  rp.client = ws;
  rp.held = null;
  clearPageTimers(rp);
  // Visible from the moment it has a client, so a socket closing mid-attach
  // (its `onClose` hides it again) never leaves an orphan visible.
  const shown = setViewed(rp, true);
  await setFrozen(rp, false);
  // Never bring the page to the front (`bringToFront`, `Target.activateTarget`):
  // that restores its minimized window onto the screen. Every tab of a
  // minimized window paints, so there is no need. Re-hide in case something
  // else restored it (a page's `window.focus()`).
  if (HEADED) await hideWindow(rp.cdp);
  await shown;
  await applyViewport(rp, msg.viewport);
  // A fresh page is about to load `msg.url`: its first state already says so
  // (never the initial about:blank — "" means the start page to the app).
  if (fresh && msg.url !== "") rp.pending = msg.url;
  await pushState(rp, true);
  sendDialog(rp);
  sendChooser(rp);
  if (fresh && msg.url !== "") navigate(rp, msg.url);
  changed();
}

function attached(ws: ClientSocket): RemotePage {
  const rp = ws.data.key ? pages.get(ws.data.key) : undefined;
  if (!rp || rp.client !== ws) throw new Error("not attached");
  return rp;
}

/** A referrer policy as the DOM spells it, as CDP does. */
const REFERRER_POLICIES = {
  "no-referrer": "noReferrer",
  "no-referrer-when-downgrade": "noReferrerWhenDowngrade",
  origin: "origin",
  "origin-when-cross-origin": "originWhenCrossOrigin",
  "same-origin": "sameOrigin",
  "strict-origin": "strictOrigin",
  "strict-origin-when-cross-origin": "strictOriginWhenCrossOrigin",
  "unsafe-url": "unsafeUrl",
} as const;

/** "" is the document's own policy, which a page cannot read: the default. */
function cdpReferrerPolicy(
  dom: string,
): (typeof REFERRER_POLICIES)[keyof typeof REFERRER_POLICIES] {
  return Object.hasOwn(REFERRER_POLICIES, dom)
    ? REFERRER_POLICIES[dom as keyof typeof REFERRER_POLICIES]
    : "strictOriginWhenCrossOrigin";
}

/** Start a navigation; its failure arrives as an `error` event, not a wait. */
function navigate(
  rp: RemotePage,
  url: string,
  from?: { referrer: string; referrerPolicy: string },
): void {
  rp.pending = url;
  refresh(rp);
  // A navigation that ends without committing (failed, or a download) stops
  // standing in for the page's URL — unless a newer one already replaced it.
  const settle = () => {
    if (rp.pending !== url) return;
    rp.pending = null;
    refresh(rp);
  };
  rp.cdp
    .send("Page.navigate", {
      url,
      ...(from?.referrer
        ? {
            referrer: from.referrer,
            referrerPolicy: cdpReferrerPolicy(from.referrerPolicy),
          }
        : {}),
    })
    .then(({ errorText }) => {
      if (!errorText) return;
      settle();
      // ERR_ABORTED: superseded by another navigation, or a download.
      if (errorText !== "net::ERR_ABORTED") {
        send(rp.client, { t: "error", message: `${url}: ${errorText}` });
      }
    })
    .catch((err: unknown) => {
      settle();
      send(rp.client, { t: "error", message: `${url}: ${errorOf(err)}` });
    });
}

async function goHistory(rp: RemotePage, delta: -1 | 1): Promise<void> {
  const { currentIndex, entries } = await rp.cdp.send(
    "Page.getNavigationHistory",
  );
  const entry = entries[currentIndex + delta];
  if (!entry) return;
  await rp.cdp.send("Page.navigateToHistoryEntry", { entryId: entry.id });
}

async function handle(ws: ClientSocket, msg: ClientMessage): Promise<void> {
  if (msg.t === "attach") return attach(ws, msg);
  const rp = attached(ws);
  const { cdp } = rp;
  switch (msg.t) {
    case "navigate":
      navigate(rp, msg.url);
      return;
    case "back":
      return goHistory(rp, -1);
    case "forward":
      return goHistory(rp, 1);
    case "reload":
      await cdp.send("Page.reload", {});
      return;
    case "stop":
      await cdp.send("Page.stopLoading");
      return;
    case "resize":
      return applyViewport(rp, msg.viewport);
    case "mouse":
      lastInput = rp;
      await cdp.send("Input.dispatchMouseEvent", {
        type: msg.type,
        x: msg.x,
        y: msg.y,
        button: msg.button,
        buttons: msg.buttons,
        clickCount: msg.clickCount,
        modifiers: msg.modifiers,
      });
      return;
    case "wheel":
      lastInput = rp;
      markMoving(rp);
      await cdp.send("Input.dispatchMouseEvent", {
        type: "mouseWheel",
        x: msg.x,
        y: msg.y,
        deltaX: msg.deltaX,
        deltaY: msg.deltaY,
        modifiers: msg.modifiers,
      });
      return;
    case "key":
      lastInput = rp;
      await cdp.send("Input.dispatchKeyEvent", {
        type: msg.type,
        key: msg.key,
        code: msg.code,
        windowsVirtualKeyCode: msg.keyCode,
        nativeVirtualKeyCode: msg.keyCode,
        text: msg.text || undefined,
        unmodifiedText: msg.text || undefined,
        modifiers: msg.modifiers,
        commands: msg.commands,
      });
      return;
    case "insertText":
      lastInput = rp;
      await cdp.send("Input.insertText", { text: msg.text });
      return;
    case "ime":
      lastInput = rp;
      await cdp.send("Input.imeSetComposition", {
        text: msg.text,
        selectionStart: msg.selectionStart,
        selectionEnd: msg.selectionEnd,
      });
      return;
    case "copy":
      send(ws, { t: "copied", text: await rp.page.evaluate(readSelection) });
      return;
    case "dialog": {
      const dialog = rp.dialog;
      rp.dialog = null;
      if (!dialog) return;
      if (msg.accept) await dialog.accept(msg.promptText);
      else await dialog.dismiss();
      return;
    }
    case "select":
      await rp.page.evaluate(applySelect, msg.value);
      return;
    case "files":
      return startUpload(ws, rp, msg.files);
    case "close":
      await rp.page.close({ runBeforeUnload: false });
      return;
  }
}
