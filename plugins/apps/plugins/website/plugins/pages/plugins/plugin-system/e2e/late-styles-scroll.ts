// The page follows the scroll even when it mounted before its stylesheets
// applied — what a tab reloaded in the background for an update does (main's
// tab-update log: "loaded by an update reload … (hidden)"). Then no ancestor
// scrolls yet at mount, and a scroll container looked up once at mount is the
// document: the page froze, whatever the scroll (the user, 2026-12-01).
//
// Holds every stylesheet back 6 s, lets the page mount, then scrolls the pane
// with the wheel and fails unless the chapter moved on.
//
// Usage:
//   ./equin run plugins/apps/plugins/website/plugins/pages/plugins/plugin-system/e2e/late-styles-scroll.ts

import {
  pageUrl,
  withBrowser,
} from "@plugins/framework/plugins/tooling/plugins/e2e-harness/e2e";
import type { E2eScript } from "@plugins/framework/plugins/tooling/plugins/e2e-harness/core";

export const e2e = {
  kind: "test",
  target: "build",
  writes: false,
  run: {
    manual: ["timing"],
    why: "Delays every stylesheet by seconds to stage a background load; slow and timing-bound.",
  },
} satisfies E2eScript;

await withBrowser(async (h) => {
  const { page } = await h.session({ viewport: { width: 1440, height: 900 } });
  await page.route(/\.css(\?|$)/, async (route) => {
    await new Promise((r) => setTimeout(r, 6000));
    await route.continue();
  });
  await page.goto(pageUrl("/about/plugin-system"));
  await page.waitForSelector("canvas");
  await page.waitForTimeout(9000);
  const chapter = () =>
    page.evaluate(() =>
      [...document.querySelectorAll(".psys-step")].findIndex((s) =>
        s.classList.contains("is-on"),
      ),
    );
  const before = await chapter();
  await page.mouse.move(300, 500);
  for (let i = 0; i < 40; i++) {
    await page.mouse.wheel(0, 200);
    await page.waitForTimeout(40);
  }
  await page.waitForTimeout(1500);
  const after = await chapter();
  console.log(`chapter before ${before}, after the wheel ${after}`);
  if (!(after > before)) throw new Error("the page did not follow the scroll");
  console.log("ok");
});
