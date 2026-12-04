// Walks every surface and state of the Places map (the side panel as a list
// and a gallery, its empty state, a place's card drilled in and floating, its
// hours, its photos, the tag picker, the tag filter box, the folded sidebar,
// the pick bar, a page laid over the map and its card, the search panel) and
// writes, per state, a screenshot and the geometry of everything drawn off
// the map: `<out>/<state>.png` and `<out>/geometry.json`.
//
// Run it on two deploys and compare: a spacing change that claims to move
// nothing is checked by diffing the two `geometry.json`, not by eye.
// Read-only: it selects, folds and types, and saves nothing.
//
// Usage:
//   ./equin run plugins/apps/plugins/places/plugins/places-map/e2e/surface-shots.ts \
//     --out "$EQUIN_SCRATCH/after" [--page <pageId>] [--place <name>] [--google <query>]
//   … --url http://equin.localhost:<port> --out "$EQUIN_SCRATCH/before"   (main)

import { mkdirSync, writeFileSync } from "node:fs";
import type { Page } from "playwright";
import {
  arg,
  pathUrl,
  withBrowser,
} from "@plugins/framework/plugins/tooling/plugins/e2e-harness/e2e";
import { clickPin } from "@plugins/map/e2e";
import type { E2eScript } from "@plugins/framework/plugins/tooling/plugins/e2e-harness/core";

export const e2e = {
  kind: "tool",
  target: "build",
  writes: false,
  run: {
    manual: ["arguments", "accounts"],
    why: "Needs the user's own places, a page that holds some, and the Google Maps key.",
  },
} satisfies E2eScript;

const out = arg("out", "/tmp/places-surfaces");
const pageId = arg("page", "");
const placeName = arg("place", "Lucid Interval");
const googleQuery = arg("google", "");
mkdirSync(out, { recursive: true });

/** One drawn box: what it is, then left, top, width, height (to half a px). */
type Box = [string, number, number, number, number];

/** Every text-bearing element and control drawn off the map, in DOM order. */
async function geometry(page: Page): Promise<Box[]> {
  return page.evaluate(() => {
    const boxes: [string, number, number, number, number][] = [];
    const half = (v: number) => Math.round(v * 2) / 2;
    for (const el of document.querySelectorAll(
      "button,a,img,input,textarea,span,div,p,li,strong,h1,h2,h3",
    )) {
      if (el.closest(".gm-style") !== null) continue;
      const own = [...el.childNodes]
        .filter((n) => n.nodeType === 3 && (n.textContent ?? "").trim() !== "")
        .map((n) => (n.textContent ?? "").trim())
        .join(" ");
      const control = /^(BUTTON|A|IMG|INPUT|TEXTAREA)$/.test(el.tagName);
      if (own === "" && !control) continue;
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) continue;
      if (r.right <= 0 || r.left >= innerWidth) continue;
      if (r.bottom <= 0 || r.top >= innerHeight) continue;
      const what =
        own !== ""
          ? own
          : (el.getAttribute("aria-label") ?? el.getAttribute("alt") ?? "");
      boxes.push([
        `${el.tagName}|${what.slice(0, 40)}`,
        half(r.left),
        half(r.top),
        half(r.width),
        half(r.height),
      ]);
    }
    return boxes;
  });
}

const states: Record<string, Box[]> = {};
const failed: string[] = [];

await withBrowser(async (h) => {
  const { page } = await h.session({
    viewport: { width: 1400, height: 900 },
    colorScheme: "light",
  });

  /** Capture the screen as it stands, under `name`. */
  async function shot(name: string): Promise<void> {
    await page.waitForTimeout(900);
    // A capture is of the app, not of what happens to be said over it: a
    // toast (a build landing, a reconnect) is taken off the picture. Hidden,
    // not dismissed: an "updated" toast has no close, and expiring it would
    // mean waiting on each state.
    await page.addStyleTag({
      content: "[data-sonner-toaster] { visibility: hidden !important; }",
    });
    // The stack's "Dismiss all" pill is drawn outside the toaster.
    await page.evaluate(() => {
      for (const b of document.querySelectorAll("button")) {
        if ((b.textContent ?? "").trim().startsWith("Dismiss all")) {
          b.style.visibility = "hidden";
        }
      }
    });
    states[name] = await geometry(page);
    await page.screenshot({ path: `${out}/${name}.png` });
    console.log(`shot: ${name} (${states[name].length} boxes)`);
  }

  /** One state: its steps, then its capture. A state that fails is named and skipped. */
  async function state(name: string, steps: () => Promise<void>) {
    try {
      await steps();
      await shot(name);
    } catch (err) {
      failed.push(name);
      console.log(
        `FAILED: ${name}: ${String(err instanceof Error ? err.message : err).split("\n")[0]}`,
      );
    }
  }

  const search = page.getByPlaceholder("Search or add places");
  const open = async (route: string) => {
    await page.goto(pathUrl(route));
    await search.waitFor({ timeout: 120_000 });
    await page.getByText("In view", { exact: false }).first().waitFor({
      timeout: 120_000,
    });
    await page.waitForTimeout(6000);
  };
  const firstRow = () =>
    page.locator("[data-row-id], [role=row], [role=option]").first();

  await open("/places");
  await state("list", async () => {});

  await state("gallery", async () => {
    await page.getByRole("radio", { name: "Gallery" }).click();
    await page.waitForTimeout(2500);
  });
  await state("list-again", async () => {
    await page.getByRole("radio", { name: "List", exact: true }).click();
  });

  // A query nothing matches: the side panel shows the search's results, empty.
  await state("search-no-match", async () => {
    await search.fill("zzqqxxzz");
    await page.getByText(/^Results for/).waitFor({ timeout: 15_000 });
    await page.waitForTimeout(4000);
  });
  await search.fill("");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(1500);

  // A place's card, drilled into the side panel.
  const name = placeName;
  await state("card-in-panel", async () => {
    await page.getByText(name, { exact: true }).first().click();
    await page
      .getByRole("link", { name: "Open in Google Maps" })
      .or(page.getByText("Open in Google Maps"))
      .first()
      .waitFor({ timeout: 30_000 });
    await page.waitForTimeout(5000);
  });
  await state("card-scrolled", async () => {
    await page.getByLabel("Note", { exact: true }).scrollIntoViewIfNeeded();
    await page
      .getByText(/^Saved /)
      .first()
      .scrollIntoViewIfNeeded();
  });
  await state("card-hours", async () => {
    const hours = page.locator("button[aria-expanded]").filter({
      hasText: /Open|Closed|Opens|Closes|hours/,
    });
    await hours.first().click();
    await page.waitForTimeout(600);
    await hours.first().scrollIntoViewIfNeeded();
  });
  await state("tag-picker", async () => {
    await page.getByRole("button", { name: /Tag$/ }).last().click();
    await page.waitForTimeout(1200);
  });
  await page.keyboard.press("Escape");
  await page.waitForTimeout(500);
  await state("photos", async () => {
    await page.getByRole("button", { name: /^See all \d+/ }).click();
    await page.getByText("More on Google Maps").waitFor({ timeout: 30_000 });
    await page.waitForTimeout(4000);
  });
  await state("card-back-from-photos", async () => {
    await page.getByRole("button", { name: "Back", exact: true }).click();
    await page.waitForTimeout(1200);
  });
  // Back to the list.
  await page.keyboard.press("Escape");
  await page.waitForTimeout(800);

  // The same card floating: the side panel hidden.
  await state("card-floating", async () => {
    await page.getByRole("button", { name: "Hide the list" }).click();
    await page.waitForTimeout(600);
    await search.fill(name);
    await page.waitForTimeout(3000);
    await clickPin(page, name);
    await page.getByLabel("Note", { exact: true }).waitFor({ timeout: 30_000 });
    await page.waitForTimeout(5000);
  });
  await page.keyboard.press("Escape");
  await search.fill("");
  await page.keyboard.press("Escape");
  await state("panel-hidden", async () => {});
  await state("panel-shown-again", async () => {
    await page.getByRole("button", { name: /^Show the list/ }).click();
    await page.waitForTimeout(1500);
  });

  // The tag sidebar: a tag picked (the filter box), then folded.
  await state("filter-box", async () => {
    await page.getByText("Bar", { exact: true }).first().click();
    await page.waitForTimeout(600);
    await page.getByText("Museum", { exact: true }).first().click();
    await page.waitForTimeout(1500);
  });
  await state("tag-menu", async () => {
    const row = page.getByText("Restaurant", { exact: true }).first();
    await row.hover();
    await page.waitForTimeout(300);
    await page
      .getByRole("button", { name: "More", exact: true })
      .first()
      .click();
    await page.getByText("Auto-set from Google types").waitFor({
      timeout: 5000,
    });
  });
  await page.keyboard.press("Escape");
  await state("sidebar-folded", async () => {
    await page.getByRole("button", { name: "Collapse sidebar" }).click();
    await page.waitForTimeout(800);
  });
  await state("sidebar-unfolded", async () => {
    await page.getByRole("button", { name: "Expand sidebar" }).click();
    await page.waitForTimeout(800);
  });

  // Drop the tags picked above: the states below start from the whole map.
  await page.getByRole("button", { name: "Clear", exact: true }).click();
  await page.waitForTimeout(1500);

  // Pick mode: the bar at the bottom of the map.
  await state("pick-bar", async () => {
    await search.fill("A custom pin");
    await page.getByText("Drop a custom pin").first().click();
    await page.getByLabel("Custom pin name").waitFor({ timeout: 10_000 });
  });
  await page.keyboard.press("Escape");
  await search.fill("");
  await page.keyboard.press("Escape");

  // Google's hits in the search panel.
  if (googleQuery !== "") {
    await state("search-google", async () => {
      await search.fill(googleQuery);
      await page.getByRole("button", { name: "Save" }).first().waitFor({
        timeout: 30_000,
      });
      await page.waitForTimeout(2500);
    });
    await search.fill("");
    await page.keyboard.press("Escape");
  }

  // The recent questions, and the newest one's thread.
  await state("ask-thread", async () => {
    await search.click();
    await page.getByText("Recent questions").waitFor({ timeout: 5000 });
    await page
      .getByText("Recent questions")
      .locator("xpath=following::button[1]")
      .click();
    await page.waitForTimeout(6000);
  });

  // A page laid over the map: its panel, then a place's card drilled in.
  if (pageId !== "") {
    await page.goto(pathUrl(`/places;page=${pageId}`));
    await state("page-overlay", async () => {
      await page.getByText("From a page").waitFor({ timeout: 120_000 });
      await page.waitForTimeout(9000);
    });
    await state("page-overlay-card", async () => {
      await firstRow().click();
      await page.getByText("Open in Google Maps").waitFor({ timeout: 30_000 });
      await page.waitForTimeout(5000);
    });
    await page.goto(
      pathUrl("/places;page=block-00000000-0000-0000-0000-000000000000"),
    );
    await state("page-overlay-missing", async () => {
      await page.getByText("From a page").waitFor({ timeout: 120_000 });
      await page.waitForTimeout(5000);
    });
  }

  // Last: the zoom is remembered, so every state after it would start from it.
  await open("/places");
  // None of the preset's places in view: zoom into a corner of the map until
  // the panel says so (a double click zooms in on its point).
  await state("none-in-view", async () => {
    const none = page.getByText(/^None of the \d+ places of/);
    for (let i = 0; i < 10 && !(await none.isVisible()); i++) {
      await page.mouse.dblclick(420, 840);
      await page.waitForTimeout(2500);
    }
    await none.waitFor({ timeout: 5000 });
    await page.mouse.move(700, 450);
  });
});

writeFileSync(`${out}/geometry.json`, JSON.stringify(states));
console.log(
  `wrote ${out}/geometry.json — ${Object.keys(states).length} states`,
);
if (failed.length > 0) console.log(`states not reached: ${failed.join(", ")}`);
