// Every list of apps shares ONE order: drags a tile in the Home gallery and
// checks the launcher popover follows, then drags it back.
//
// Usage:
//   ./equin run plugins/apps-core/plugins/app-launcher/e2e/shared-order.ts

import {
  pathUrl,
  report,
  withBrowser,
} from "@plugins/framework/plugins/tooling/plugins/e2e-harness/e2e";
import type { E2eScript } from "@plugins/framework/plugins/tooling/plugins/e2e-harness/core";
import type { Page } from "playwright";

export const e2e = {
  kind: "test",
  target: "build",
  writes: true,
  run: "auto",
} satisfies E2eScript;

const r = report("app-launcher: one app order across Home and the launcher");

/** The tile names of the Home gallery, in order. */
async function homeOrder(page: Page): Promise<string[]> {
  return page
    .locator("[data-row-key]")
    .evaluateAll((els) => els.map((e) => e.getAttribute("data-row-key") ?? ""));
}

async function drag(page: Page, from: string, to: string, after: boolean) {
  const src = page.locator(`[data-row-key="${from}"]`).first();
  const dst = page.locator(`[data-row-key="${to}"]`).first();
  const a = await src.boundingBox();
  const b = await dst.boundingBox();
  if (!a || !b) throw new Error(`no box for ${from} or ${to}`);
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(a.x + a.width / 2 + 8, a.y + a.height / 2, {
    steps: 4,
  });
  const x = after ? b.x + b.width * 0.8 : b.x + b.width * 0.2;
  await page.mouse.move(x, b.y + b.height / 2, { steps: 20 });
  await page.waitForTimeout(200);
  await page.mouse.up();
  await page.waitForTimeout(1500);
}

await withBrowser(async (h) => {
  const { page } = await h.session({ viewport: { width: 1400, height: 900 } });
  await page.goto(pathUrl("/home"));
  await page.locator('[data-row-key="mail"]').first().waitFor();
  const before = await homeOrder(page);
  console.log("home before:", before.join(" "));
  const first = before[0]!;

  await drag(page, "mail", first, false);
  const moved = await homeOrder(page);
  console.log("home after: ", moved.join(" "));
  r.ok("Home: Mail moved to the front", moved[0] === "mail");

  await page.goto(pathUrl("/pages"));
  await page.locator('button[aria-label="All apps"]').hover();
  await page.waitForTimeout(1200);
  const launcher = await page
    .locator(
      "[role=dialog] [data-row-key], [data-radix-popper-content-wrapper] [data-row-key]",
    )
    .evaluateAll((els) => els.map((e) => e.getAttribute("data-row-key") ?? ""));
  console.log("launcher:   ", launcher.join(" "));
  r.ok("launcher: Mail first too", launcher[0] === "mail");

  // Put it back where it was.
  await page.goto(pathUrl("/home"));
  await page.locator('[data-row-key="mail"]').first().waitFor();
  const idx = before.indexOf("mail");
  await drag(page, "mail", before[idx - 1]!, true);
  const restored = await homeOrder(page);
  console.log("restored:   ", restored.join(" "));
  r.ok("Home: order restored", restored.join(" ") === before.join(" "));
});

await r.finish();
