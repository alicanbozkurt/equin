// The phone ⋯ menu on a page, at the Phone size with touch: which bubbles it
// fans out, and — where an embedded app set (the demo) sits under equin's own
// frame — that its "<label> Apps" bubble opens the embed's app grid, a tile
// there switches the embed's app (the page stays; only its embed tail, the
// demo's place, follows), and the page's own
// "Apps" lists the page's apps.
//
// Usage:
//   ./equin run plugins/apps-core/plugins/phone-actions/e2e/embed-apps.ts \
//     --path /about/demo --expect "Apps,Demo Apps,Wish,More" \
//     [--switch-to Pages] [--composition website] [--out <dir>]
//
// --switch-to: the tile picked in the embed's sheet (the first bubble whose
// label ends in " Apps"); omitted, nothing is picked.

import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  arg,
  boot,
  pathUrl,
  report,
  requireArg,
  snap,
  withBrowser,
} from "@plugins/framework/plugins/tooling/plugins/e2e-harness/e2e";
import type { E2eScript } from "@plugins/framework/plugins/tooling/plugins/e2e-harness/core";
import { deviceSize } from "@plugins/primitives/plugins/dom/plugins/device-sizes/core";

export const e2e = {
  kind: "test",
  target: "build",
  writes: false,
  run: {
    manual: ["arguments"],
    why: "Requires --path and --expect: the page and the bubbles it should offer.",
  },
} satisfies E2eScript;

const USAGE =
  'embed-apps.ts --path <route> --expect "Apps,Wish,More" [--switch-to <app>] [--out <dir>]';
const path = requireArg("path", USAGE);
const expected = requireArg("expect", USAGE).split(",");
const switchTo = arg("switch-to");
const out =
  arg("out") ?? join(mkdtempSync(join(tmpdir(), "embed-apps-")), "shot");
const FAB = "[data-phone-action-button]";
const SHEET = "[data-slot=bottom-sheet-content]";
const phone = deviceSize("Phone");
const r = report(`phone ⋯ menu on ${path}`);

await withBrowser(async (h) => {
  const { page } = await h.session({
    viewport: { width: phone.w, height: phone.h },
    touch: true,
    label: "phone",
  });
  const url = pathUrl(path);
  await boot(page, url, { marker: FAB, settleMs: 2500, timeoutMs: 90_000 });

  /** The bubbles fanned out from the ⋯ (its own overlay's buttons). */
  const bubbles = () =>
    page.evaluate((fab) => {
      const button = document.querySelector(fab)!;
      return [...button.parentElement!.querySelectorAll("button[aria-label]")]
        .filter((b) => b !== button)
        .map((b) => b.getAttribute("aria-label")!);
    }, FAB);
  const openMenu = async () => {
    await page.locator(FAB).tap();
    await page.waitForTimeout(500);
  };
  const pick = async (label: string) => {
    await page
      .locator(`${FAB} >> xpath=..`)
      .locator(`button[aria-label="${label}"]`)
      .tap();
    await page.locator(SHEET).waitFor({ timeout: 5000 });
    await page.waitForTimeout(600);
  };
  const sheetTiles = () =>
    page.locator(SHEET).evaluate((el) =>
      (el as HTMLElement).innerText
        .split("\n")
        .map((t) => t.trim())
        .filter((t) => t !== ""),
    );
  async function embedApp() {
    return page.evaluate(
      () =>
        document
          .querySelector("[data-app-embed]")
          ?.getAttribute("data-app-embed") ?? null,
    );
  }

  // An embed's offer comes once it is booted and has a box: wait for every
  // expected bubble (or give up after 30 s and report what is offered).
  const deadline = Date.now() + 30_000;
  let offered = await bubbles();
  while (
    JSON.stringify(offered) !== JSON.stringify(expected) &&
    Date.now() < deadline
  ) {
    await page.waitForTimeout(500);
    offered = await bubbles();
  }
  r.note(`embed: ${String(await embedApp())}`);
  await openMenu();
  r.ok(
    `the ⋯ offers ${expected.join(", ")}`,
    JSON.stringify(offered) === JSON.stringify(expected),
    offered.join(", "),
  );
  await snap(page, out, "menu");

  const nested = offered.find((l) => l !== "Apps" && l.endsWith(" Apps"));
  if (nested === undefined) {
    r.note("no embed's Apps offered: nothing more to check");
    return;
  }
  await pick(nested);
  const fabOpacity = await page
    .locator(FAB)
    .evaluate((el) => getComputedStyle(el).opacity);
  r.ok("the ⋯ steps away while the embed's sheet is open", fabOpacity === "0");
  const embedTiles = await sheetTiles();
  r.note(`${nested}: ${embedTiles.join(", ")}`);
  await snap(page, out, "embed-apps");

  if (switchTo !== undefined) {
    await page.locator(SHEET).getByText(switchTo, { exact: true }).tap();
    await page.waitForTimeout(2500);
    r.ok(
      `the embed switched to ${switchTo}`,
      (await embedApp()) === switchTo.toLowerCase(),
      String(await embedApp()),
    );
    r.ok(
      "the page stayed where it was (only its embed tail moved)",
      new URL(page.url()).pathname === path ||
        new URL(page.url()).pathname.startsWith(`${path}/at/`),
      page.url(),
    );
    r.ok(
      "the sheet closed and the ⋯ is back",
      (await page.locator(SHEET).count()) === 0 &&
        (await page
          .locator(FAB)
          .evaluate((el) => getComputedStyle(el).opacity)) === "1",
    );
  } else {
    await page.keyboard.press("Escape");
    await page.waitForTimeout(600);
  }

  if (offered.includes("Apps")) {
    await openMenu();
    await pick("Apps");
    const pageTiles = await sheetTiles();
    r.note(`Apps: ${pageTiles.join(", ")}`);
    r.ok(
      "the page's Apps is not the embed's",
      JSON.stringify(pageTiles) !== JSON.stringify(embedTiles),
    );
    await snap(page, out, "page-apps");
  }
});

r.note(`screenshots: ${out}-*.png`);
await r.finish();
