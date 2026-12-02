// Back claims on a phone: the browser's Back (what Android's system Back
// sends) closes what is open before it navigates.
//
// At the Phone size with a real touch screen:
//   1. Tasks: long-press a row (selection mode) → Back leaves the mode, the
//      URL unchanged; the next Back navigates.
//   2. ⋯ → Apps → Back closes the sheet, the URL unchanged.
//   3. Home: long-press a row (its menu, a sheet) → Back closes it.
//   4. Tasks → a task → Back returns to Tasks; Forward goes to the task.
// Then on a desktop with a mouse: Tasks → a task → Back, and a checkbox
// selection pushes no history entry.
//
// Usage:
//   ./equin run plugins/primitives/plugins/pane/plugins/back-claim/e2e/back-claim.ts [--out <dir>]

import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { CDPSession, Page } from "playwright";
import {
  arg,
  pathUrl,
  report,
  snap,
  withBrowser,
} from "@plugins/framework/plugins/tooling/plugins/e2e-harness/e2e";
import type { E2eScript } from "@plugins/framework/plugins/tooling/plugins/e2e-harness/core";
import { waitForScreenReady } from "@plugins/framework/plugins/tooling/plugins/e2e-harness/plugins/page-ready/core";
import { deviceSize } from "@plugins/primitives/plugins/dom/plugins/device-sizes/core";

export const e2e = {
  kind: "test",
  target: "build",
  writes: false,
  run: {
    manual: ["heavy"],
    why: "Loads Tasks and Home at the phone size and on a desktop, pressing Back through sheets and selection.",
  },
} satisfies E2eScript;

const out = arg("out") ?? mkdtempSync(join(tmpdir(), "back-claim-"));
const phone = deviceSize("Phone");
const r = report("Back claims");

/** A same-document traversal resolves no navigation: Playwright times out. */
function sameDocument(err: unknown): void {
  if (!(err instanceof Error) || !/Timeout/.test(err.message)) throw err;
}

/** The browser's Back, as a user presses it (not a script's history.back()). */
async function pressBack(page: Page): Promise<void> {
  await page.goBack({ waitUntil: "commit", timeout: 3000 }).catch(sameDocument);
  await page.waitForTimeout(600);
}

/** The browser's Forward. */
async function pressForward(page: Page): Promise<void> {
  await page
    .goForward({ waitUntil: "commit", timeout: 3000 })
    .catch(sameDocument);
  await page.waitForTimeout(600);
}

async function hold(cdp: CDPSession, page: Page, x: number, y: number) {
  const point = [{ x, y, id: 1, radiusX: 4, radiusY: 4, force: 1 }];
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: point,
  });
  await page.waitForTimeout(700);
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
  await page.waitForTimeout(600);
}

async function firstRow(page: Page, n = 0) {
  return page.evaluate((index) => {
    const rows = [...document.querySelectorAll("[data-row-key]")].filter(
      (el) => {
        const b = el.getBoundingClientRect();
        return (
          b.width > 40 &&
          b.height > 20 &&
          b.top > 60 &&
          b.bottom < window.innerHeight - 80
        );
      },
    );
    const el = rows[index];
    if (!el) return null;
    const b = el.getBoundingClientRect();
    return {
      x: b.left + Math.min(b.width / 3, 60),
      y: b.top + b.height / 2,
    };
  }, n);
}

const selectionShown = (page: Page) =>
  page.evaluate(() => {
    const bar = document.querySelector('[data-selection-bar="bottom"]');
    return bar !== null && !bar.hasAttribute("inert");
  });

const sheetOpen = (page: Page) =>
  page.evaluate(
    () =>
      [...document.querySelectorAll("[data-sheet-mover]")].filter((el) =>
        el.hasAttribute("data-open"),
      ).length > 0,
  );

const path = (page: Page) => new URL(page.url()).pathname;

async function open(page: Page, route: string) {
  await page.goto(pathUrl(route), { waitUntil: "domcontentloaded" });
  await waitForScreenReady(page);
  await page.waitForTimeout(1500);
}

await withBrowser(async (h) => {
  // ---- Phone -------------------------------------------------------------
  {
    const s = await h.session({
      viewport: { width: phone.w, height: phone.h },
      touch: true,
      label: "phone",
    });
    const page = s.page;
    const cdp = await page.context().newCDPSession(page);

    // 1. Selection mode.
    await open(page, "/home");
    await open(page, "/agents/tasks");
    const row = await firstRow(page);
    if (row === null) r.fail("tasks: a row to press", "no row on screen");
    else {
      await hold(cdp, page, row.x, row.y);
      r.ok(
        "tasks: long-press enters selection mode",
        await selectionShown(page),
      );
      const before = path(page);
      await snap(page, join(out, "phone"), "selected");
      await pressBack(page);
      r.ok("tasks: Back leaves selection mode", !(await selectionShown(page)));
      r.ok("tasks: …and stays on Tasks", path(page) === before, path(page));
      await pressBack(page);
      r.ok("tasks: the next Back navigates", path(page) !== before, path(page));
    }

    // 2. ⋯ → Apps.
    await open(page, "/agents/tasks");
    const before2 = path(page);
    const fab = page.locator("[data-phone-action-button]").first();
    await fab.tap();
    await page.waitForTimeout(400);
    await page.getByRole("button", { name: "Apps", exact: true }).first().tap();
    await page.waitForTimeout(900);
    r.ok("⋯ → Apps opens a sheet", await sheetOpen(page));
    await snap(page, join(out, "phone"), "apps");
    await pressBack(page);
    r.ok("⋯ → Apps: Back closes the sheet", !(await sheetOpen(page)));
    r.ok("⋯ → Apps: …and stays", path(page) === before2, path(page));

    // 3. A row menu sheet (a list without selection).
    await open(page, "/home");
    const before3 = path(page);
    const homeRow = await firstRow(page);
    if (homeRow === null) r.fail("home: a row to press", "no row on screen");
    else {
      await hold(cdp, page, homeRow.x, homeRow.y);
      const menu = await sheetOpen(page);
      r.ok("home: long-press opens the row's menu sheet", menu);
      await snap(page, join(out, "phone"), "row-menu");
      await pressBack(page);
      r.ok("home: Back closes the row menu", !(await sheetOpen(page)));
      r.ok("home: …and stays", path(page) === before3, path(page));
    }

    // 4. Tasks → Task → Back.
    await open(page, "/agents/tasks");
    const list = path(page);
    const taskRow = await firstRow(page);
    if (taskRow === null) r.fail("tasks → task: a row", "no row on screen");
    else {
      await page.touchscreen.tap(taskRow.x, taskRow.y);
      await page.waitForTimeout(1500);
      const task = path(page);
      r.ok("tasks → task opens it", task !== list, task);
      await pressBack(page);
      r.ok("task → Back returns to Tasks", path(page) === list, path(page));
      await pressForward(page);
      r.ok("Forward goes to the task again", path(page) === task, path(page));
    }
  }

  // ---- Desktop -----------------------------------------------------------
  {
    const s = await h.session({
      viewport: { width: 1400, height: 900 },
      label: "desktop",
    });
    const page = s.page;
    await open(page, "/agents/tasks");
    const list = path(page);
    const length0 = await page.evaluate(() => history.length);
    const box = page.locator('[role="checkbox"], input[type=checkbox]');
    const row = await firstRow(page);
    if (row !== null) {
      await page.mouse.move(row.x, row.y);
      await page.waitForTimeout(300);
    }
    if ((await box.count()) > 0) {
      await box.first().click({ force: true });
      await page.waitForTimeout(600);
      r.ok(
        "desktop: a checkbox selection pushes no history entry",
        (await page.evaluate(() => history.length)) === length0,
      );
      await page.keyboard.press("Escape");
    } else r.note("desktop: no checkbox found to select");
    if (row !== null) {
      await page.mouse.click(row.x, row.y);
      await page.waitForTimeout(1500);
      const task = path(page);
      r.ok("desktop: tasks → task", task !== list, task);
      await pressBack(page);
      r.ok("desktop: Back returns to Tasks", path(page) === list, path(page));
    }
  }
});

r.note(`screenshots in ${out}`);
await r.finish();
