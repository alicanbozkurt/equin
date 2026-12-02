// The vision page follows the scroll even when it mounted before its stylesheet
// applied — what a tab reloaded in the background for an update does. Its ladder
// scroll looks the pane's scroll container up once (findScrollParent), so it
// mounts only once the page's styles apply (dom/page-styles); before them no
// ancestor scrolls yet and the container would be the document, which never
// scrolls (plugin-system's page froze that way, 2026-12-01).
//
// Holds every stylesheet back 6 s, lets the page mount, then scrolls the pane
// with the wheel and fails unless the chapter moved on.
//
// Usage:
//   ./equin run plugins/apps/plugins/website/plugins/pages/plugins/vision/e2e/late-styles-scroll.ts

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
  await page.goto(pageUrl("/about/vision"));
  await page.waitForSelector(".vs-step", { state: "attached" });
  await page.waitForTimeout(9000);
  const chapter = () =>
    page.evaluate(() =>
      [...document.querySelectorAll(".vs-step")].findIndex((s) =>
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
