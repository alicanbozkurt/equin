// Touch long-press on rows and cards, at the Phone size with a real touch
// screen: nothing is drawn at rest (no ⋯, no checkbox); a long-press on a row
// either opens its actions as a menu (a view without selection) or selects
// it (a view with selection: tinted, no box, the bottom bar showing the
// count — and, for the one row selected, the row's own actions).
//
// Usage:
//   ./equin run plugins/primitives/plugins/row-actions/e2e/touch-long-press.ts \
//     [--routes /home,/sonata] [--out <dir>]
//
// The long-press is a real one: CDP touch events, held 700ms in place, so the
// gestures primitive's timer (or the touch drag's pick-up, on a draggable
// row) decides, exactly as on a phone.

import { mkdirSync, mkdtempSync } from "node:fs";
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
    why: "Loads several apps at the phone size and long-presses a row in each.",
  },
} satisfies E2eScript;

const routes: readonly string[] = (
  arg("routes") ?? "/home,/sonata,/prototypes,/files,/agents/tasks"
)
  .split(",")
  .map((r) => r.trim())
  .filter(Boolean);
const out = arg("out") ?? mkdtempSync(join(tmpdir(), "touch-long-press-"));
mkdirSync(out, { recursive: true });

const phone = deviceSize("Phone");
const r = report("touch long-press");

const slug = (route: string): string =>
  route.replace(/^\/+|\/+$/g, "").replace(/[^a-z0-9]+/gi, "-") || "root";

/** A finger held still at (x, y) for `ms`, then lifted. */
async function hold(
  cdp: CDPSession,
  page: Page,
  x: number,
  y: number,
  ms: number,
): Promise<void> {
  const point = [{ x, y, id: 1, radiusX: 4, radiusY: 4, force: 1 }];
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: point,
  });
  await page.waitForTimeout(ms);
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
  await page.waitForTimeout(400);
}

/** A point on the n-th on-screen row or card (a DataView row, `data-row-key`). */
async function rowCentre(
  page: Page,
  n: number,
): Promise<{ x: number; y: number; label: string } | null> {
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
      // Left of centre: away from a trailing cluster or a primary button.
      x: b.left + Math.min(b.width / 3, 60),
      y: b.top + b.height / 2,
      label: (el.textContent ?? "").trim().slice(0, 40),
    };
  }, n);
}

interface Seen {
  menuOpen: boolean;
  menuRows: number;
  barShown: boolean;
  barText: string;
  checkboxes: number;
  tinted: number;
  visibleMore: number;
  /** Buttons the selected row relayed into the bar. */
  relayed: number;
}

async function look(page: Page): Promise<Seen> {
  return page.evaluate(() => {
    const visible = (el: Element) => {
      const b = el.getBoundingClientRect();
      const s = getComputedStyle(el);
      return (
        b.width > 1 &&
        b.height > 1 &&
        s.visibility !== "hidden" &&
        Number(s.opacity) > 0.05
      );
    };
    // The row's own actions, or a menu the surface opens for the row itself
    // (Files' right-click menu, which lists the same actions).
    const menu = [
      ...document.querySelectorAll('[data-folded-actions], [role="menu"]'),
    ].find(visible);
    const bar = document.querySelector('[data-selection-bar="bottom"]');
    return {
      menuOpen: menu !== undefined,
      menuRows: menu
        ? menu.querySelectorAll('button, [role="menuitem"]').length
        : 0,
      barShown: bar !== null && !bar.hasAttribute("inert"),
      barText: bar && !bar.hasAttribute("inert") ? (bar.textContent ?? "") : "",
      checkboxes: [
        ...document.querySelectorAll('input[type=checkbox], [role="checkbox"]'),
      ].filter(visible).length,
      tinted: document.querySelectorAll("[data-touch-selected]").length,
      relayed: bar
        ? bar.querySelectorAll("[data-relayed-actions] button").length
        : 0,
      // A row's or a card's own ⋯ (the phone action button is not one).
      visibleMore: [
        ...document.querySelectorAll(
          '.group\\/row-actions button[aria-label="Actions"]',
        ),
      ].filter(visible).length,
    };
  });
}

await withBrowser(async (h) => {
  const s = await h.session({
    viewport: { width: phone.w, height: phone.h },
    touch: true,
    label: "phone",
  });
  const page = s.page;
  const cdp = await page.context().newCDPSession(page);

  for (const route of routes) {
    await page.goto(pathUrl(route), { waitUntil: "domcontentloaded" });
    await waitForScreenReady(page);
    await page.waitForTimeout(1500);
    const prefix = join(out, slug(route));

    const rest = await look(page);
    r.ok(
      `${route}: nothing at rest`,
      rest.visibleMore === 0 && rest.checkboxes === 0,
      `${rest.visibleMore} visible ⋯, ${rest.checkboxes} checkboxes`,
    );
    await snap(page, prefix, "rest");

    const first = await rowCentre(page, 0);
    if (first === null) {
      r.fail(`${route}: a row to press`, "no row-actions anchor on screen");
      continue;
    }
    await hold(cdp, page, first.x, first.y, 700);
    const after = await look(page);
    await snap(page, prefix, "long-press");
    const opened = after.menuOpen || after.barShown;
    r.ok(
      `${route}: a long-press on "${first.label}" opens its menu or selects it`,
      opened,
      after.menuOpen
        ? `menu, ${after.menuRows} entries`
        : after.barShown
          ? `selected (${after.tinted} tinted, ${after.checkboxes} boxes), bar: ${after.barText}`
          : "nothing happened",
    );
    if (after.barShown) {
      r.ok(`${route}: no checkbox in selection mode`, after.checkboxes === 0);
      r.ok(`${route}: the selected row is tinted`, after.tinted === 1);
      r.ok(
        `${route}: the bar carries the one selected row's own actions`,
        after.relayed > 0,
        `${after.relayed} relayed buttons`,
      );
      // A tap on a second row adds it.
      const second = await rowCentre(page, 1);
      if (second !== null) {
        await page.touchscreen.tap(second.x, second.y);
        await page.waitForTimeout(400);
        const two = await look(page);
        await snap(page, prefix, "two-selected");
        r.ok(
          `${route}: a tap adds a row`,
          two.tinted === 2,
          `${two.tinted} tinted, bar: ${two.barText}`,
        );
        r.ok(
          `${route}: two selected: only the bulk actions`,
          two.relayed === 0,
        );
      }
      const clear = page.getByRole("button", { name: "Clear selection" });
      await clear.tap();
      await page.waitForTimeout(400);
      r.ok(`${route}: ✕ leaves selection mode`, !(await look(page)).barShown);
    } else if (after.menuOpen) {
      await page.keyboard.press("Escape");
      await page.waitForTimeout(300);
    }
  }
});

r.note(`screenshots in ${out}`);
await r.finish();
