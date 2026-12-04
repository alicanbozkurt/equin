// Places on a phone: the map under the search pill and chips, the list's
// sheet at each rest, a place's card in the sheet (peek, half, full, its
// facts) and the tag filter sheet. Writes, per state, a screenshot and the geometry of
// everything drawn off the map: `<out>/<state>.png` and `<out>/geometry.json`.
// The phone-width companion of `surface-shots.ts`: run it on two deploys and
// diff the two `geometry.json`. Read-only.
//
// Usage:
//   ./equin run plugins/apps/plugins/places/plugins/places-map/e2e/sheet-shots.ts \
//     --out "$EQUIN_SCRATCH/sheet-after" [--place <name>]
//   … --url http://equin.localhost:<port> --out "$EQUIN_SCRATCH/sheet-before"   (main)

import { mkdirSync, writeFileSync } from "node:fs";
import {
  arg,
  pathUrl,
  withBrowser,
} from "@plugins/framework/plugins/tooling/plugins/e2e-harness/e2e";
import type { E2eScript } from "@plugins/framework/plugins/tooling/plugins/e2e-harness/core";

export const e2e = {
  kind: "tool",
  target: "build",
  writes: false,
  run: {
    manual: ["arguments", "accounts"],
    why: "Needs the user's own places and the Google Maps key.",
  },
} satisfies E2eScript;

const out = arg("out", "/tmp/places-sheet");
const placeName = arg("place", "Lucid Interval");
mkdirSync(out, { recursive: true });

type Box = [string, number, number, number, number];
const states: Record<string, Box[]> = {};

await withBrowser(async (h) => {
  const { page } = await h.session({
    viewport: { width: 390, height: 844 },
    colorScheme: "light",
    touch: true,
  });

  async function shot(name: string): Promise<void> {
    await page.waitForTimeout(1200);
    await page.addStyleTag({
      content: "[data-sonner-toaster] { visibility: hidden !important; }",
    });
    states[name] = await page.evaluate(() => {
      for (const b of document.querySelectorAll("button")) {
        if ((b.textContent ?? "").trim().startsWith("Dismiss all")) {
          b.style.visibility = "hidden";
        }
      }
      const boxes: [string, number, number, number, number][] = [];
      const half = (v: number) => Math.round(v * 2) / 2;
      for (const el of document.querySelectorAll(
        "button,a,img,input,textarea,span,div,p,li,strong,h1,h2,h3",
      )) {
        if (el.closest(".gm-style") !== null) continue;
        const own = [...el.childNodes]
          .filter(
            (n) => n.nodeType === 3 && (n.textContent ?? "").trim() !== "",
          )
          .map((n) => (n.textContent ?? "").trim())
          .join(" ");
        const control = /^(BUTTON|A|IMG|INPUT|TEXTAREA)$/.test(el.tagName);
        if (own === "" && !control) continue;
        const r = el.getBoundingClientRect();
        if (r.width <= 0 || r.height <= 0) continue;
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
    await page.screenshot({ path: `${out}/${name}.png` });
    console.log(`shot: ${name} (${states[name].length} boxes)`);
  }

  await page.goto(pathUrl("/places"));
  const search = page.getByPlaceholder("Search or add places");
  await search.waitFor({ timeout: 120_000 });
  await page.getByRole("radio", { name: /^In view \d+/ }).waitFor({
    timeout: 120_000,
  });
  await page.waitForTimeout(8000);
  // The map under the search pill and the chips, the list's sheet at its peek.
  await shot("phone-map");

  const raise = page.getByRole("button", { name: "Raise the sheet" });
  await raise.click();
  await shot("list-half");
  await raise.click();
  await shot("list-full");

  // A place's card in the sheet: its peek, then raised.
  await page.getByText(placeName, { exact: true }).first().click();
  await page.getByRole("button", { name: "Close", exact: true }).waitFor({
    timeout: 30_000,
  });
  await page.waitForTimeout(5000);
  await shot("card-open");
  // As it opens it may already stand above its peek: raise it to full.
  if (await raise.isVisible()) {
    await raise.click();
    await shot("card-raised");
  }
  if (await raise.isVisible()) {
    await raise.click();
  }
  await shot("card-full");
  await page
    .getByText(/^Saved /)
    .first()
    .scrollIntoViewIfNeeded();
  await shot("card-facts");
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await page.waitForTimeout(1000);

  // The tag tree as the chips' filter sheet.
  await page.getByRole("button", { name: /^Tags/ }).first().click();
  await page.waitForTimeout(2000);
  await shot("tag-sheet");
});

writeFileSync(`${out}/geometry.json`, JSON.stringify(states));
console.log(
  `wrote ${out}/geometry.json — ${Object.keys(states).length} states`,
);
