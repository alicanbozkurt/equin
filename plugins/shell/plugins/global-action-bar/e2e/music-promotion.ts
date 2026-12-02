// A promoted action-bar item on a phone (`ActionBar.Item` `phone.promoted`):
// the music button is a row of ⋯ → More while nothing plays, and its own
// entry in the ⋯ menu (not in More) while music plays.
//
// At the Phone size on a touch screen: music stopped → in More only; music
// started from More's row → that panel stays open; then playing → in the ⋯
// menu, not in More; the music stopped while the menu is open (the service's
// cross-tab `stop` command, as another tab's button sends it) → the entry
// leaves the open menu and the row is back in More. Then the panel opened
// from the menu entry survives a Stop pressed in it.
//
// Usage:
//   ./equin run plugins/shell/plugins/global-action-bar/e2e/music-promotion.ts [--path /files] [--out <dir>/shot]

import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Locator, Page } from "playwright";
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

const path = arg("path") ?? "/files";
const out =
  arg("out") ?? join(mkdtempSync(join(tmpdir(), "music-promotion-")), "shot");
const phone = deviceSize("Phone");
const r = report("phone music promotion");

async function tapOn(page: Page, locator: Locator) {
  const box = await locator.boundingBox();
  if (box === null) throw new Error(`not on screen: ${locator.toString()}`);
  await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
}

const fab = (page: Page) => page.locator("[data-phone-action-button]").first();

async function openMenu(page: Page) {
  await tapOn(page, fab(page));
  await page.waitForTimeout(600);
}

async function closeAll(page: Page) {
  for (let i = 0; i < 3; i++) {
    await page.keyboard.press("Escape");
    await page.waitForTimeout(350);
  }
  // The menu (no dialog) closes on a tap of its scrim / the ×.
  if ((await fab(page).getAttribute("aria-expanded")) === "true") {
    await tapOn(page, fab(page));
    await page.waitForTimeout(400);
  }
}

/** The music button as drawn and tappable: in a dialog (More) or in the menu. */
async function musicPlaces(page: Page) {
  return page.evaluate(() => {
    const nameOf = (b: HTMLElement) =>
      (b.getAttribute("aria-label") ?? b.textContent ?? "").trim();
    const found = [...document.querySelectorAll<HTMLElement>("button")].filter(
      (b) => {
        const label = nameOf(b);
        // The idle label, or "<title> — <app>" while playing.
        return /^Background music$| — /.test(label);
      },
    );
    const visible = found.filter((b) => {
      if (b.closest("[inert]")) return false;
      const rect = b.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return false;
      let el: HTMLElement | null = b;
      while (el) {
        if (Number(getComputedStyle(el).opacity) === 0) return false;
        el = el.parentElement;
      }
      return true;
    });
    return {
      inMore: visible.filter((b) => b.closest('[role="dialog"]')).length,
      inMenu: visible.filter((b) => !b.closest('[role="dialog"]')).length,
      labels: visible.map(nameOf),
    };
  });
}

/** The music panel, by its "Now playing" heading. */
const nowPlayingPanel = (page: Page) =>
  page.getByText("Now playing", { exact: true }).first();

/** Taps More's music row and waits until its panel shows (the sheet may still be rising). */
async function openMusicPanel(page: Page) {
  const row = page.getByRole("button", { name: "Background music" }).first();
  for (let i = 0; i < 3; i++) {
    await tapOn(page, row);
    // Not shown within 2 s: the tap landed while the sheet was still
    // moving — tap again.
    for (let t = 0; t < 10; t++) {
      await page.waitForTimeout(200);
      if (await nowPlayingPanel(page).isVisible()) return;
    }
  }
  throw new Error("the music panel did not open from More's row");
}

async function openMore(page: Page) {
  await openMenu(page);
  await tapOn(
    page,
    page.getByRole("button", { name: "More", exact: true }).first(),
  );
  await page.waitForTimeout(1200);
}

/** Stops the music the way another browser tab's button does. */
async function stopFromAnotherTab(page: Page) {
  await page.evaluate(async () => {
    const ch = new BroadcastChannel("equin.background-music");
    const playing = await new Promise<string>((resolve, reject) => {
      const t = setTimeout(() => reject(new Error("no page plays")), 3000);
      ch.onmessage = (
        e: MessageEvent<{ t: string; from: string; now: unknown }>,
      ) => {
        if (e.data.t === "state" && e.data.now !== null) {
          clearTimeout(t);
          resolve(e.data.from);
        }
      };
      ch.postMessage({ t: "hello", from: "e2e-remote" });
    });
    ch.postMessage({ t: "cmd", from: "e2e-remote", to: playing, cmd: "stop" });
    ch.close();
  });
  await page.waitForTimeout(800);
}

await withBrowser(async (h) => {
  const { page } = await h.session({
    viewport: { width: phone.w, height: phone.h },
    touch: true,
    label: "phone",
  });
  await boot(page, pathUrl(path), { settleMs: 1500, timeoutMs: 90_000 });

  // 1. Nothing plays: the menu has no music entry, More has its row.
  await openMenu(page);
  await snap(page, out, "1-menu-stopped");
  const menuStopped = await musicPlaces(page);
  r.ok(
    "stopped: no music entry in the menu",
    menuStopped.inMenu === 0,
    JSON.stringify(menuStopped),
  );
  await tapOn(
    page,
    page.getByRole("button", { name: "More", exact: true }).first(),
  );
  await page.waitForTimeout(1200);
  const moreStopped = await musicPlaces(page);
  r.ok(
    "stopped: the music row is in More",
    moreStopped.inMore === 1,
    JSON.stringify(moreStopped),
  );

  // 2. Start music from More's row: its panel stays open as it starts.
  await openMusicPanel(page);
  const source = page
    .locator('[role="dialog"] button')
    .filter({ hasText: /Ambience|Sonata|Isle|Play|Chord/ })
    .first();
  await tapOn(page, source);
  await page.waitForTimeout(2500);
  await snap(page, out, "2-started-from-more");
  const dialogs = await page.locator('[role="dialog"]').count();
  r.ok(
    "started from More: its panel is still open",
    dialogs >= 2,
    `dialogs: ${dialogs}`,
  );
  await closeAll(page);

  // 3. Playing: in the menu, not in More.
  await openMenu(page);
  await snap(page, out, "3-menu-playing");
  const menuPlaying = await musicPlaces(page);
  r.ok(
    "playing: the music entry is in the menu",
    menuPlaying.inMenu === 1,
    JSON.stringify(menuPlaying),
  );
  await tapOn(
    page,
    page.getByRole("button", { name: "More", exact: true }).first(),
  );
  await page.waitForTimeout(1200);
  await snap(page, out, "3-more-playing");
  const morePlaying = await musicPlaces(page);
  r.ok(
    "playing: no music row in More",
    morePlaying.inMore === 0,
    JSON.stringify(morePlaying),
  );
  await closeAll(page);

  // 4. Stopped while the menu is open: the entry leaves it; More has the row.
  await openMenu(page);
  await stopFromAnotherTab(page);
  await snap(page, out, "4-menu-stopped-while-open");
  const menuAfterStop = await musicPlaces(page);
  r.ok(
    "stopped while open: the entry left the menu",
    menuAfterStop.inMenu === 0,
    JSON.stringify(menuAfterStop),
  );
  await closeAll(page);
  await openMore(page);
  const moreAfterStop = await musicPlaces(page);
  r.ok(
    "stopped while open: the row is back in More",
    moreAfterStop.inMore === 1,
    JSON.stringify(moreAfterStop),
  );

  // 5. Play again, open the panel from the menu entry, Stop in it: the
  //    panel stays; at the next open the entry is gone.
  await openMusicPanel(page);
  await tapOn(page, source);
  await page.waitForTimeout(2500);
  await closeAll(page);
  await openMenu(page);
  await tapOn(page, page.getByRole("button", { name: / — / }).first());
  await page.waitForTimeout(1000);
  await snap(page, out, "5-panel-from-menu");
  const stop = page
    .locator('[role="dialog"]')
    .getByRole("button", { name: /^Stop/ })
    .first();
  await tapOn(page, stop);
  await page.waitForTimeout(1000);
  await snap(page, out, "5-panel-after-stop");
  const panelOpen = await page.locator('[role="dialog"]').count();
  r.ok(
    "stop from the menu's panel: the panel stays open",
    panelOpen >= 1,
    `dialogs: ${panelOpen}`,
  );
  await closeAll(page);
  await openMenu(page);
  const finalMenu = await musicPlaces(page);
  r.ok(
    "after the panel closed: the entry left the menu",
    finalMenu.inMenu === 0,
    JSON.stringify(finalMenu),
  );
  r.note(`screenshots: ${out}-*.png`);
});
await r.finish();
