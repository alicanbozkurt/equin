// The phone's More sheet (⋯ → More): every action-bar item is a full-width
// labelled row — with background music playing too (its equalizer glyph is a
// live glyph, which used to keep it a lone icon square).
//
// Opens the app at the Phone size on a touch screen, starts the first
// background-music source from the music row's panel, then opens More again
// and checks that every item in the sheet spans the sheet's width.
//
// Usage:
//   ./equin run plugins/shell/plugins/global-action-bar/e2e/more-sheet.ts [--path /home] [--out <dir>/shot]

import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Page } from "playwright";
import {
  arg,
  boot,
  pathUrl,
  report,
  snap,
  withBrowser,
} from "@plugins/framework/plugins/tooling/plugins/e2e-harness/e2e";
import type { E2eScript } from "@plugins/framework/plugins/tooling/plugins/e2e-harness/core";
import { deviceSize } from "@plugins/primitives/plugins/dom/plugins/device-sizes/core";

export const e2e = {
  kind: "test",
  target: "build",
  writes: false,
  run: "auto",
} satisfies E2eScript;

const path = arg("path") ?? "/home";
const out =
  arg("out") ?? join(mkdtempSync(join(tmpdir(), "more-sheet-")), "shot");
const phone = deviceSize("Phone");
const r = report("phone More sheet");

/** A finger tap at the element's centre (whatever floats over the page). */
async function tapOn(page: Page, locator: ReturnType<Page["locator"]>) {
  const box = await locator.boundingBox();
  if (box === null) throw new Error(`not on screen: ${locator.toString()}`);
  await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
}

async function openMore(page: Page) {
  await tapOn(page, page.locator("[data-phone-action-button]").first());
  await page.waitForTimeout(400);
  await tapOn(
    page,
    page.getByRole("button", { name: "More", exact: true }).first(),
  );
  await page.waitForTimeout(1500);
}

/** Width of each item box in the sheet, against the sheet's own width. */
async function itemWidths(page: Page) {
  return page.evaluate(() => {
    // The sheet listing the bar: the dialog holding the notifications row.
    const dialog = [...document.querySelectorAll('[role="dialog"]')].find(
      (d) =>
        d.querySelector(
          '[aria-label^="Notifications"], [aria-label^="Background music"]',
        ) !== null || /Notifications/.test(d.textContent ?? ""),
    );
    if (!dialog) return null;
    const boxes = [...dialog.querySelectorAll("button, a")]
      .filter((el) => el.getBoundingClientRect().height >= 36)
      .map((el) => ({
        name: (el.getAttribute("aria-label") ?? el.textContent ?? "")
          .trim()
          .slice(0, 50),
        w: Math.round(el.getBoundingClientRect().width),
      }));
    return { sheet: Math.round(dialog.getBoundingClientRect().width), boxes };
  });
}

await withBrowser(async (h) => {
  const { page } = await h.session({
    viewport: { width: phone.w, height: phone.h },
    touch: true,
    label: "phone",
  });
  const url = pathUrl(path);
  await boot(page, url, { settleMs: 1500, timeoutMs: 90_000 });

  await openMore(page);
  await page.waitForTimeout(3000);
  await snap(page, out, "idle");
  r.note(
    `dialogs: ${JSON.stringify(await page.evaluate(() => [...document.querySelectorAll('[role="dialog"]')].map((d) => d.textContent?.slice(0, 300))))}`,
  );
  r.note(`idle: ${JSON.stringify(await itemWidths(page))}`);

  // Start the first music source from the music row's panel.
  await tapOn(
    page,
    page.getByRole("button", { name: /Background music/ }).first(),
  );
  await page.waitForTimeout(800);
  await snap(page, out, "music-panel");
  const source = page
    .locator('[role="dialog"] button')
    .filter({ hasText: /Ambience|Sonata|Isle|Play/ })
    .first();
  r.note(
    `music panel: ${(await page.locator('[role="dialog"]').last().innerText()).replace(/\s+/g, " ").slice(0, 300)}`,
  );
  await tapOn(page, source);
  await page.waitForTimeout(2500);
  await page.keyboard.press("Escape");
  await page.waitForTimeout(500);
  await page.keyboard.press("Escape");
  await page.waitForTimeout(500);

  await openMore(page);
  await snap(page, out, "playing");
  const widths = await itemWidths(page);
  r.note(`playing: ${JSON.stringify(widths)}`);
  if (widths === null) {
    r.fail("the More sheet did not open");
    return;
  }
  const narrow = widths.boxes.filter((b) => b.w < widths.sheet * 0.7);
  r.ok(
    `every item spans the sheet (${widths.boxes.length} rows)`,
    narrow.length === 0,
    `items narrower than a row: ${JSON.stringify(narrow)}`,
  );
  r.note(`screenshots: ${out}-*.png`);
});
await r.finish();
