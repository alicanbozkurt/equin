/**
 * The live demo when the browser takes its IndexedDB storage away under the
 * worker — an iOS Safari visitor's boot failed with "Failed to execute
 * 'transaction' on 'IDBDatabase': The database connection is closing"
 * (report-1796577235-yiii8t): WebKit closed PGlite's IDBFS connection mid-boot,
 * and IDBFS (which caches its connection and hears none of its events) failed
 * the next sync with it. Chromium force-closes a context's connections the
 * same way when the origin's IndexedDB is cleared (DevTools' Clear site data,
 * CDP's `Storage.clearDataForOrigin`), which is what this script does. In one
 * fresh context:
 *
 *  1. mid-boot: the demo is entered and, as soon as PGlite's database exists
 *     (its IDBFS connection is open), the origin's IndexedDB is cleared — the
 *     boot is declined as interrupted, a fresh host boots, and the
 *     interruption is reported once (HostBootInterrupted);
 *  2. serving: the origin's IndexedDB is cleared again — the host ends
 *     `storage-lost`, the page boots a fresh one, and it is reported once
 *     (HostStorageLost);
 *  3. a versionchange: another page deletes the stores' database while the
 *     host serves — the worker gives its connection up at once (the delete is
 *     not blocked), the host ends and a fresh one boots;
 *  4. no page error, no failed host boot.
 *
 * Manual only — nothing runs this automatically.
 *   ./equin run plugins/apps/plugins/website/plugins/landing/plugins/screenshot/e2e/storage-closed.ts [--out /tmp/demo-storage-closed] [--close-delay-ms 0] [--headed]
 */
import {
  arg,
  pathUrl,
  report,
  snap,
  withBrowser,
} from "@plugins/framework/plugins/tooling/plugins/e2e-harness/e2e";
import {
  AGENT_MANAGER_LOCATION,
  bootDemo,
  demoPath,
  MARKER,
  RENDER_TIMEOUT_MS,
} from "./internal/demo-pages";
import type { E2eScript } from "@plugins/framework/plugins/tooling/plugins/e2e-harness/core";

export const e2e = {
  kind: "test",
  target: "build",
  writes: false,
  run: {
    manual: ["timing"],
    why: "clears the origin's IndexedDB at a moment of the boot it reads from polling; whether that lands before the boot's last IndexedDB work depends on timing",
  },
} satisfies E2eScript;

const OUT = arg("out") ?? "/tmp/demo-storage-closed";
/** How long after PGlite's database appears step 1 clears the storage: later lands in the boot's PGlite work. */
const CLOSE_DELAY_MS = Number(arg("close-delay-ms") ?? "0");
const STORES = "equin-host--demo-workspace--stores";
const PGLITE = "/pglite/equin-host--demo-workspace--db";

const r = report(
  "website · the live demo survives the browser closing its IndexedDB storage under the worker",
);

await withBrowser(async (h) => {
  const { context, page, captured } = await h.session({
    label: "storage-closed",
  });
  try {
    const consoleLines: string[] = [];
    const posted: string[] = [];
    const watch = (p: typeof page): void => {
      p.on("console", (m) => consoleLines.push(`[${m.type()}] ${m.text()}`));
      p.on("request", (req) => {
        const body = req.postData();
        if (req.method() === "POST" && body !== null)
          posted.push(`${new URL(req.url()).pathname} ${body}`);
      });
    };
    watch(page);
    // The host's worker logs where the page cannot see: a SharedWorker's
    // console, read through the browser's own CDP session.
    const workerLines: string[] = [];
    const browserCdp = await context.browser()!.newBrowserCDPSession();
    browserCdp.on("Target.targetCreated", (event) => {
      const { targetInfo } = event as {
        targetInfo: { type: string; targetId: string };
      };
      if (targetInfo.type !== "shared_worker") return;
      void (async () => {
        const { sessionId } = (await browserCdp.send("Target.attachToTarget", {
          targetId: targetInfo.targetId,
          flatten: false,
        })) as { sessionId: string };
        await browserCdp.send("Target.sendMessageToTarget", {
          sessionId,
          message: JSON.stringify({ id: 1, method: "Runtime.enable" }),
        });
      })().catch((err: unknown) => workerLines.push(`[attach failed] ${err}`));
    });
    browserCdp.on("Target.receivedMessageFromTarget", (event) => {
      const { message } = event as { message: string };
      const msg = JSON.parse(message) as {
        method?: string;
        params?: {
          type: string;
          args: { value?: unknown; description?: string }[];
        };
      };
      if (msg.method !== "Runtime.consoleAPICalled" || msg.params === undefined)
        return;
      workerLines.push(
        `[worker ${msg.params.type}] ${msg.params.args.map((a) => String(a.value ?? a.description ?? "")).join(" ")}`,
      );
    });
    await browserCdp.send("Target.setDiscoverTargets", { discover: true });
    const url = pathUrl(demoPath(AGENT_MANAGER_LOCATION));
    const origin = new URL(url).origin;
    const cdp = await context.newCDPSession(page);
    const clearIndexedDb = async (): Promise<void> => {
      await cdp.send("Storage.clearDataForOrigin", {
        origin,
        storageTypes: "indexeddb",
      });
    };
    const listDbs = async (p: typeof page): Promise<string[]> =>
      p.evaluate(async () =>
        (await indexedDB.databases())
          .map((d) => d.name ?? "")
          .filter((n) => n.includes("equin-host--"))
          .sort(),
      );
    const waitFor = async (
      what: () => boolean,
      timeoutMs: number,
    ): Promise<boolean> => {
      const deadline = Date.now() + timeoutMs;
      while (!what() && Date.now() < deadline) await page.waitForTimeout(100);
      return what();
    };
    const reportedKind = (kind: string): string[] =>
      posted.filter((p) => p.includes(kind));
    const dumpOnFailure = async (step: string): Promise<void> => {
      for (const l of consoleLines) console.log(`console: ${l.slice(0, 600)}`);
      for (const l of workerLines) console.log(`${l.slice(0, 800)}`);
      for (const e of captured.pageErrors) console.log(`page error: ${e}`);
      for (const p of posted.filter((p) =>
        /PortHostBootError|HostBoot|HostStorage/.test(p),
      ))
        console.log(`reported: ${p.slice(0, 800)}`);
      await snap(page, OUT, `0-failed-${step}`, { allowBlank: true });
    };

    // 1. Mid-boot: cleared once PGlite's IDBFS connection is open.
    const booting = bootDemo(page, url, {
      marker: MARKER,
      timeoutMs: RENDER_TIMEOUT_MS * 3,
    });
    let pgliteOpenAtMs: number | null = null;
    const started = Date.now();
    while (Date.now() - started < RENDER_TIMEOUT_MS) {
      // The page may still be navigating to the demo: a read across that is
      // retried, any other failure thrown.
      const dbs = await listDbs(page).then(
        (names) => ({ kind: "read" as const, names }),
        (err: unknown) => {
          if (
            err instanceof Error &&
            /Execution context was destroyed|navigating/.test(err.message)
          )
            return { kind: "navigating" as const };
          throw err;
        },
      );
      if (dbs.kind === "read" && dbs.names.includes(PGLITE)) {
        pgliteOpenAtMs = Date.now() - started;
        break;
      }
      await page.waitForTimeout(25);
    }
    r.ok(
      "1: PGlite's database appears while the demo boots",
      pgliteOpenAtMs !== null,
      `${pgliteOpenAtMs} ms after entering`,
    );
    if (CLOSE_DELAY_MS > 0) await page.waitForTimeout(CLOSE_DELAY_MS);
    await clearIndexedDb();
    try {
      await booting;
    } catch (err) {
      await dumpOnFailure("1");
      throw err;
    }
    r.ok("1: the demo boots and renders the Agent Manager", true);
    await snap(page, OUT, "1-booted-after-mid-boot-close");
    const interrupted = consoleLines.some((l) =>
      l.includes("the browser cut the host's boot short"),
    );
    r.ok(
      "1: the boot was declined as interrupted and booted again (else the clear landed after the boot's last IndexedDB work)",
      interrupted,
    );
    if (interrupted) {
      r.ok(
        "1: the interruption is reported once (HostBootInterrupted)",
        await waitFor(
          () => reportedKind("HostBootInterrupted").length > 0,
          15_000,
        ),
        reportedKind("HostBootInterrupted")[0]?.slice(0, 600),
      );
    }

    // 2. Serving: cleared under the running host.
    const bootLines = () =>
      consoleLines.filter((l) => /\[demo-scope\].*host ready in/.test(l))
        .length;
    const bootsBefore = bootLines();
    await clearIndexedDb();
    r.ok(
      "2: the host ends storage-lost and the page boots a fresh one",
      await waitFor(() => bootLines() > bootsBefore, RENDER_TIMEOUT_MS * 2),
      consoleLines.filter((l) => l.includes("[demo-scope]")).at(-1),
    );
    try {
      await page
        .locator(MARKER)
        .first()
        .waitFor({ timeout: RENDER_TIMEOUT_MS });
    } catch (err) {
      await dumpOnFailure("2");
      throw err;
    }
    await snap(page, OUT, "2-booted-after-serving-close");
    r.ok(
      "2: the loss is reported once (HostStorageLost)",
      await waitFor(() => reportedKind("HostStorageLost").length > 0, 15_000),
      reportedKind("HostStorageLost")[0]?.slice(0, 600),
    );

    // 3. A versionchange: another page deletes the stores' database.
    const lostBefore = reportedKind("HostStorageLost").length;
    const other = await context.newPage();
    watch(other);
    await other.goto(pathUrl("/about/vision"));
    const deleted = await other.evaluate(
      (name) =>
        new Promise<string>((resolve, reject) => {
          const req = indexedDB.deleteDatabase(name);
          let blocked = false;
          req.onblocked = () => (blocked = true);
          req.onsuccess = () =>
            resolve(blocked ? "blocked, then deleted" : "deleted");
          req.onerror = () => reject(req.error);
        }),
      STORES,
    );
    r.ok(
      "3: the delete completes — the worker gave its connection up",
      deleted.endsWith("deleted"),
      deleted,
    );
    await other.close();
    r.ok(
      "3: the host ends storage-lost and the page boots a fresh one",
      await waitFor(
        () => reportedKind("HostStorageLost").length > lostBefore,
        RENDER_TIMEOUT_MS,
      ),
    );
    try {
      await page
        .locator(MARKER)
        .first()
        .waitFor({ timeout: RENDER_TIMEOUT_MS });
    } catch (err) {
      await dumpOnFailure("3");
      throw err;
    }
    await snap(page, OUT, "3-booted-after-versionchange");
    r.note(`databases now: ${(await listDbs(page)).join(", ")}`);

    // 4. Nothing failed on the way.
    r.eq("4: no page error", captured.pageErrors, []);
    r.eq(
      "4: no failed host boot reported or logged",
      [
        ...captured.consoleErrors.filter((e) =>
          /PortHostBootError|connection is closing/i.test(e),
        ),
        ...reportedKind("PortHostBootError"),
      ],
      [],
    );
    for (const e of captured.consoleErrors) r.note(`console error: ${e}`);
  } finally {
    await context.close();
  }
});

await r.finish();
