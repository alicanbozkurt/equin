// Pin names at rest on a touch screen: opens Places at the Phone size with
// touch, the camera at street level (zoom 16) on `--lat` / `--lng`, and
// screenshots the map — every name that fits is drawn beside its pin, none
// over another name or pin. A second session with a mouse, same camera, is
// the comparison: names there show only on hover.
//
//   ./equin run plugins/apps/plugins/places/plugins/places-map/e2e/names-at-rest.ts \
//     [--lat 52.5105 --lng 13.4585] [--out <path prefix>]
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
import { NAMES_AT_REST_ZOOM } from "@plugins/map/core";
import { pinsOnScreen } from "@plugins/map/e2e";

export const e2e = {
  kind: "test",
  target: "build",
  writes: false,
  run: {
    manual: ["stateful"],
    why: "needs saved places around --lat / --lng (the default is a dense spot of one user's places)",
  },
} satisfies E2eScript;

const lat = Number(arg("lat") ?? "52.5105");
const lng = Number(arg("lng") ?? "13.4585");
const out =
  arg("out") ?? join(mkdtempSync(join(tmpdir(), "names-at-rest-")), "shot");
const phone = deviceSize("Phone");
const r = report("places names at rest");
const CAMERA_KEY = "s:map.camera:places.map";

/** Puts the remembered Places camera on the street-level view, then reloads into it. */
async function openAtStreet(page: Page) {
  await boot(page, pathUrl("/places"), { settleMs: 1500, timeoutMs: 90_000 });
  await pinsOnScreen(page);
  await page.evaluate(
    ({ key, center, zoom }) => {
      const raw = localStorage.getItem(key);
      if (raw === null) throw new Error(`no remembered camera at ${key}`);
      const entry = JSON.parse(raw) as { v: unknown };
      entry.v = { center, zoom };
      localStorage.setItem(key, JSON.stringify(entry));
    },
    { key: CAMERA_KEY, center: { lat, lng }, zoom: NAMES_AT_REST_ZOOM },
  );
  await boot(page, pathUrl("/places"), { settleMs: 3000, timeoutMs: 90_000 });
  // The canvas is what this checks; the hidden pin list is not waited on
  // (it can stay empty after a reload at a remembered camera).
  await page.waitForTimeout(2000);
}

await withBrowser(async (h) => {
  const touch = await h.session({
    viewport: { width: phone.w, height: phone.h },
    touch: true,
    label: "touch",
  });
  await openAtStreet(touch.page);
  await snap(touch.page, out, "touch");

  const mouse = await h.session({
    viewport: { width: phone.w, height: phone.h },
    label: "mouse",
  });
  await openAtStreet(mouse.page);
  await snap(mouse.page, out, "mouse");
  r.note(`screenshots: ${out}-touch.png, ${out}-mouse.png`);
});
await r.finish();
