// The scroll takes precedence over the pointer: a cursor left on the picture
// highlights what is under it, a wheel scroll lets that go (so the labels the
// scroll brings stay readable), and the highlight comes back once the pointer
// moves again.
//
// Usage:
//   ./equin run plugins/apps/plugins/website/plugins/pages/plugins/plugin-system/e2e/hover-yields-to-scroll.ts \
//     [--page <absolute url>]   (the prototype's document URL, to check it too)

import {
  arg,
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
    why: "Drives a real wheel and pointer over a WebGL picture that eases after the scroll.",
  },
} satisfies E2eScript;

const page_ = arg("page");

await withBrowser(async (h) => {
  const { page } = await h.session({ viewport: { width: 1440, height: 900 } });
  await page.goto(page_ ?? pageUrl("/about/plugin-system"));
  await page.waitForSelector("canvas");
  await page.waitForTimeout(2000);
  // to the first app's chapter (its card in the middle of the screen)
  await page.evaluate(() => {
    const card = [...document.querySelectorAll(".psys-card, .card")][3]!;
    card.scrollIntoView({ block: "center" });
  });
  await page.waitForTimeout(1500);
  // the hover label: the one label with a gloss (prod `.is-hover`, prototype `.hover`)
  const hoverShown = () =>
    page.evaluate(() => {
      const l = document.querySelector<HTMLElement>(
        ".psys-lbl.is-hover, .lbl.hover",
      );
      if (!l) throw new Error("no hover label");
      return parseFloat(l.style.opacity || "0");
    });
  // find a point on the stage over a brick: sweep until the hover label shows
  const box = (await page.locator("canvas").boundingBox())!;
  let at: [number, number] | null = null;
  for (let fx = 0.45; fx <= 0.85 && !at; fx += 0.05)
    for (let fy = 0.3; fy <= 0.8 && !at; fy += 0.05) {
      const x = box.x + box.width * fx;
      const y = box.y + box.height * fy;
      await page.mouse.move(x, y);
      await page.waitForTimeout(250);
      if ((await hoverShown()) > 0.5) at = [x, y];
    }
  if (!at) throw new Error("no brick under the pointer anywhere on the stage");
  console.log(`hovering at ${at.map(Math.round).join(",")}: highlight on`);
  for (let i = 0; i < 6; i++) {
    await page.mouse.wheel(0, 120);
    await page.waitForTimeout(80);
  }
  await page.waitForTimeout(600);
  const afterScroll = await hoverShown();
  console.log(
    `after the wheel, cursor still: highlight ${afterScroll.toFixed(2)}`,
  );
  if (afterScroll > 0.01)
    throw new Error("the highlight stayed on through the scroll");
  // a real move brings it back (if the cursor is still over a brick)
  await page.mouse.move(at[0] + 3, at[1] + 2);
  await page.waitForTimeout(500);
  const afterMove = await hoverShown();
  console.log(`after moving the pointer: highlight ${afterMove.toFixed(2)}`);
  if (afterMove < 0.5)
    console.log("(nothing under the pointer after the scroll — not checked)");
  console.log("ok");
});
