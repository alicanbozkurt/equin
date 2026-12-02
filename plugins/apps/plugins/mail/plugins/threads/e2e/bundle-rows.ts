// Mail's bundle rows against the thread rows around them, and how a bundle
// opens and closes.
//
//   ./equin run plugins/apps/plugins/mail/plugins/threads/e2e/bundle-rows.ts \
//     [--out "$EQUIN_SCRATCH/bundles"] [--color-scheme dark|light] [--viewport 1400x900]
//
// Opens the Inbox (Mail sorting on, so its bundles are fold rows) and, for
// the first bundle row and the first thread row below it, prints where each
// column starts (the glyph, who, the subject) and where the time ends, and
// each row's height: a bundle row lines up when every number matches. Then
// writes `<out>-closed.png`, opens the bundle filming the lift (`<out>-open-
// <ms>.png` at 0, 45, 90, 135, 180 and 400 ms after the press),
// `<out>-open.png`, and closes it again (`<out>-close-<ms>.png`). Only
// toggles the bundle's expand state (per device) — never marks anything.
// Prints geometry only: never a subject, address or name.

import {
  arg,
  pathUrl,
  snap,
  withBrowser,
} from "@plugins/framework/plugins/tooling/plugins/e2e-harness/e2e";
import type { E2eScript } from "@plugins/framework/plugins/tooling/plugins/e2e-harness/core";
import type { Page } from "playwright";

export const e2e = {
  kind: "tool",
  target: "build",
  writes: false,
  run: {
    manual: ["accounts"],
    why: "Reads the bundles of a connected mail account's Inbox.",
  },
} satisfies E2eScript;

const out = arg("out", "/tmp/bundles");
const scheme = (arg("color-scheme") ?? "dark") as "dark" | "light";
const [vw, vh] = arg("viewport", "1400x900").split("x").map(Number);

type Geometry = {
  glyphX: number;
  glyphW: number;
  whoX: number;
  subjectX: number;
  timeRight: number;
  height: number;
};

/** Where a row's columns are: the lead glyph, then the grid's cells. */
function rowGeometry(sel: string): Geometry | null {
  const row = document.querySelector(sel);
  if (!row) return null;
  const grid = row.querySelector('[class*="grid-cols-"]');
  if (!grid) return null;
  const cells = [...grid.children].map((c) => c.getBoundingClientRect());
  // The glyph: the row box's first visible leaf box before the grid.
  const box = row.getBoundingClientRect();
  const lead = [...row.querySelectorAll("span, svg")].find((el) => {
    const r = el.getBoundingClientRect();
    return (
      r.width > 8 && r.width <= 32 && r.left < cells[0]!.left && r.height > 8
    );
  });
  const g = lead?.getBoundingClientRect();
  const time = cells[3]!;
  const timeText = [...grid.children[3]!.querySelectorAll("span")].at(-1);
  return {
    glyphX: Math.round(g?.left ?? -1),
    glyphW: Math.round(g?.width ?? -1),
    whoX: Math.round(cells[0]!.left),
    subjectX: Math.round(cells[1]!.left),
    timeRight: Math.round(
      timeText?.getBoundingClientRect().right ?? time.right,
    ),
    height: Math.round(box.height),
  };
}

async function geometry(page: Page): Promise<void> {
  const fold = await page.evaluate(rowGeometry, "[data-fold-row]");
  const thread = await page.evaluate(
    rowGeometry,
    "[data-row-key]:not([data-fold-row])",
  );
  console.log("bundle row:", JSON.stringify(fold));
  console.log("thread row:", JSON.stringify(thread));
}

await withBrowser(async (h) => {
  const { page } = await h.session({
    viewport: { width: vw ?? 1400, height: vh ?? 900 },
    colorScheme: scheme,
  });
  await page.goto(pathUrl("/mail"), { waitUntil: "domcontentloaded" });
  const fold = page.locator("[data-fold-row]").first();
  await fold.waitFor({ timeout: 60_000 });
  await page.waitForTimeout(1500);
  // Start closed.
  if ((await fold.getAttribute("aria-expanded")) === "true") {
    await fold.locator("button, a").first().click();
    await page.waitForTimeout(600);
  }
  await fold.scrollIntoViewIfNeeded();
  await page.evaluate(() => window.scrollBy(0, 0));
  await geometry(page);
  await snap(page, out, "closed");
  const press = fold.locator('[aria-expanded="false"]').first();
  const target = (await press.count()) > 0 ? press : fold;
  const t0 = Date.now();
  await target.click();
  for (const ms of [0, 45, 90, 135, 180, 400]) {
    const wait = ms - (Date.now() - t0);
    if (wait > 0) await page.waitForTimeout(wait);
    await snap(page, out, `open-${ms}`);
  }
  await snap(page, out, "open");
  const lifted = await page.evaluate(() => {
    const row = document.querySelector("[data-fold-row]");
    const card = row?.closest("[data-fold-row]")?.parentElement?.parentElement;
    if (!card) return null;
    const s = getComputedStyle(card);
    return {
      margin: s.margin,
      radius: s.borderRadius,
      shadow: s.boxShadow.slice(0, 60),
      transition: s.transitionDuration,
    };
  });
  console.log("open group:", JSON.stringify(lifted));
  const close = page
    .locator(
      '[data-fold-row] [aria-expanded="true"], [data-fold-row][aria-expanded="true"]',
    )
    .first();
  const t1 = Date.now();
  await close.click();
  for (const ms of [0, 90, 400]) {
    const wait = ms - (Date.now() - t1);
    if (wait > 0) await page.waitForTimeout(wait);
    await snap(page, out, `close-${ms}`);
  }
});
