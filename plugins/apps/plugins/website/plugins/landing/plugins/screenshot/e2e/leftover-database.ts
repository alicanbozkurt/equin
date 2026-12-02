/**
 * The live demo where the browser kept PGlite's IndexedDB database but lost
 * the stores' database (which holds the lifecycle record that says what the
 * rest is) — an iOS Safari visitor's boot failed on it with "Database already
 * exists, cannot load from tarball" (report-1796222117-lqruoe): the open took
 * the storage for fresh and loaded the snapshot into a data dir that already
 * held a database. In one fresh context:
 *
 *  1. the demo boots from its snapshot, and stores both databases;
 *  2. every tab of the demo closes (the worker retires); from a page outside
 *     the demo, the stores' database alone is deleted — PGlite's stays;
 *  3. the demo is entered again: it boots (the Agent Manager renders), its
 *     boot report says it started from the snapshot after deleting the
 *     leftover, and the leftover is reported to the page's server;
 *  4. no page error, no failed host boot.
 *
 * Manual only — nothing runs this automatically.
 *   ./equin run plugins/apps/plugins/website/plugins/landing/plugins/screenshot/e2e/leftover-database.ts [--out /tmp/demo-leftover-database] [--headed]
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
  run: "auto",
} satisfies E2eScript;

const OUT = arg("out") ?? "/tmp/demo-leftover-database";
const STORES = "equin-host--demo-workspace--stores";
const PGLITE = "/pglite/equin-host--demo-workspace--db";

const r = report(
  "website · the live demo boots where the browser kept PGlite's database but lost its record",
);

await withBrowser(async (h) => {
  const { context, page, captured } = await h.session({
    label: "leftover-database",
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
    const url = pathUrl(demoPath(AGENT_MANAGER_LOCATION));

    // 1. A first visit: booted from the snapshot, both databases stored.
    await bootDemo(page, url, {
      marker: MARKER,
      timeoutMs: RENDER_TIMEOUT_MS * 2,
    });
    await snap(page, OUT, "1-first-boot");
    const listDbs = async (p: typeof page): Promise<string[]> =>
      p.evaluate(async () =>
        (await indexedDB.databases())
          .map((d) => d.name ?? "")
          .filter((n) => n.includes("equin-host--"))
          .sort(),
      );
    r.eq(
      "1: the first boot stored both databases",
      await listDbs(page),
      [PGLITE, STORES].sort(),
    );

    // 2. No tab of the demo left: the worker retires, closing its storage.
    // The stores' database alone is then deleted, from a page outside the
    // demo — its delete waits (blocked) until the worker's connection closes.
    await page.close();
    const outside = await context.newPage();
    watch(outside);
    await outside.goto(pathUrl("/about/vision"));
    await outside.evaluate(
      (name) =>
        new Promise<void>((resolve, reject) => {
          const req = indexedDB.deleteDatabase(name);
          req.onsuccess = () => resolve();
          req.onerror = () => reject(req.error);
        }),
      STORES,
    );
    r.eq(
      "2: PGlite's database is left alone, without its record",
      await listDbs(outside),
      [PGLITE],
    );

    // 3. Entered again: the host boots, from the snapshot, past the leftover.
    consoleLines.length = 0;
    try {
      await bootDemo(outside, url, {
        marker: MARKER,
        timeoutMs: RENDER_TIMEOUT_MS * 2,
      });
    } catch (err) {
      for (const l of consoleLines) r.note(`console: ${l.slice(0, 600)}`);
      for (const e of captured.pageErrors) r.note(`page error: ${e}`);
      for (const p of posted.filter((p) => p.includes("PortHostBootError")))
        r.note(`reported: ${p.slice(0, 800)}`);
      await snap(outside, OUT, "0-failed", { allowBlank: true });
      throw err;
    }
    r.ok("3: the demo boots and renders the Agent Manager", true);
    await snap(outside, OUT, "3-booted");
    r.ok(
      "3: the boot report says it started from the snapshot after deleting the leftover",
      consoleLines.some((l) =>
        /\[demo-scope\].*data: snapshot \(after deleting \/pglite\/equin-host--demo-workspace--db, which nothing recorded\)/.test(
          l,
        ),
      ),
      consoleLines.find((l) => l.includes("[demo-scope]"))?.slice(0, 400),
    );
    r.eq(
      "3: both databases are stored again",
      await listDbs(outside),
      [PGLITE, STORES].sort(),
    );
    const deadline = Date.now() + 15_000;
    const reported = () =>
      posted.find((p) => p.includes("HostStorageLeftover"));
    while (reported() === undefined && Date.now() < deadline)
      await outside.waitForTimeout(250);
    r.ok(
      "3: the leftover is reported to the page's server",
      reported() !== undefined,
      (reported() ?? posted.map((p) => p.slice(0, 120)).join(" | ")).slice(
        0,
        600,
      ),
    );

    // 4. Nothing failed on the way.
    r.eq("4: no page error", captured.pageErrors, []);
    r.eq(
      "4: no console error names a failed host boot",
      captured.consoleErrors.filter((e) =>
        /PortHostBootError|tarball/i.test(e),
      ),
      [],
    );
    for (const e of captured.consoleErrors) r.note(`console error: ${e}`);
  } finally {
    await context.close();
  }
});

await r.finish();
