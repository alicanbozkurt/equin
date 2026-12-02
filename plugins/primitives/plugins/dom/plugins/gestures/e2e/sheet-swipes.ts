// The phone sheets' swipes, by real touches in Chromium (CDP touch events):
// Places' DetentSheet dragged by its grabber and by its body (at half, and at
// full with its list at the top or scrolled down), and the ⋯ More sheet
// closed by a drag down on its body. Also lists, for the perf question, which
// non-passive touchmove listeners the page carries (a blocking one makes the
// browser wait for the page before it scrolls).
//
// Usage:
//   ./equin run plugins/primitives/plugins/dom/plugins/gestures/e2e/sheet-swipes.ts [--out <dir>/shot]

import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { CDPSession, Page } from "playwright";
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
  run: {
    manual: ["stateful"],
    why: "drives Places' sheet over the deploy's own saved places: a deploy with none has no list to scroll",
  },
} satisfies E2eScript;

const out =
  arg("out") ?? join(mkdtempSync(join(tmpdir(), "sheet-swipes-")), "shot");
const phone = deviceSize("Phone");
const r = report("phone sheet swipes");

/** One finger from (x, y0) to (x, y1) in `steps` moves, ~16ms apart. */
async function drag(
  cdp: CDPSession,
  x: number,
  y0: number,
  y1: number,
  steps = 12,
) {
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ x, y: y0 }],
  });
  for (let i = 1; i <= steps; i++) {
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [{ x, y: y0 + ((y1 - y0) * i) / steps }],
    });
    await new Promise((res) => setTimeout(res, 16));
  }
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
  await new Promise((res) => setTimeout(res, 600));
}

const detent = (page: Page) =>
  page.evaluate(
    () =>
      document
        .querySelector("[data-detent-sheet]")
        ?.getAttribute("data-detent") ?? null,
  );

/** The sheet body's scroller (the DetentSheet's second child). */
const bodyScroll = (page: Page) =>
  page.evaluate(() => {
    const s = document.querySelector("[data-detent-sheet]");
    const body = s?.children[1] as HTMLElement | undefined;
    return body ? Math.round(body.scrollTop) : null;
  });

/** Every non-passive touchmove / touchstart listener: on window, document and elements. */
async function blockingListeners(cdp: CDPSession, page: Page) {
  const found: string[] = [];
  const targets: Array<[string, string]> = [
    ["window", "window"],
    ["document", "document"],
  ];
  const n = await page.evaluate(() => {
    const all = [...document.querySelectorAll("*")];
    (window as unknown as { __all: Element[] }).__all = all;
    return all.length;
  });
  for (const [name, expr] of targets) {
    const { result } = await cdp.send("Runtime.evaluate", { expression: expr });
    const { listeners } = await cdp.send("DOMDebugger.getEventListeners", {
      objectId: result.objectId!,
    });
    for (const l of listeners)
      if ((l.type === "touchmove" || l.type === "touchstart") && !l.passive) {
        // Whose: the handler's source around where it is defined.
        const { scriptSource } = await cdp.send("Debugger.getScriptSource", {
          scriptId: l.scriptId,
        });
        const line = scriptSource.split("\n")[l.lineNumber] ?? "";
        const src = line.slice(
          Math.max(0, l.columnNumber - 120),
          l.columnNumber + 80,
        );
        found.push(`${name} ${l.type}: ${src}`);
      }
  }
  for (let i = 0; i < n; i++) {
    const { result } = await cdp.send("Runtime.evaluate", {
      expression: `window.__all[${i}]`,
    });
    const { listeners } = await cdp.send("DOMDebugger.getEventListeners", {
      objectId: result.objectId!,
    });
    for (const l of listeners)
      if ((l.type === "touchmove" || l.type === "touchstart") && !l.passive) {
        const desc = await page.evaluate((j) => {
          const el = (window as unknown as { __all: Element[] }).__all[j]!;
          return `${el.tagName.toLowerCase()}${el.getAttribute("data-slot") ? `[data-slot=${el.getAttribute("data-slot")}]` : ""}${el.hasAttribute("data-overlay-panel") ? "[data-overlay-panel]" : ""}${el.hasAttribute("data-detent-sheet") ? "[data-detent-sheet]" : ""}`;
        }, i);
        found.push(`${desc} ${l.type}`);
      }
  }
  return found;
}

await withBrowser(async (h) => {
  const { page } = await h.session({
    viewport: { width: phone.w, height: phone.h },
    touch: true,
    label: "phone",
  });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Debugger.enable");
  await boot(page, pathUrl("/places"), { settleMs: 3000, timeoutMs: 90_000 });

  r.note(
    `blocking touch listeners: ${JSON.stringify(await blockingListeners(cdp, page))}`,
  );

  // The ⋯ More sheet: a drag down on its body closes it.
  const button = await page
    .locator("[data-phone-action-button]")
    .first()
    .boundingBox();
  if (button) {
    await page.touchscreen.tap(
      button.x + button.width / 2,
      button.y + button.height / 2,
    );
    // The bubbles fan out from the button: read the box once they rest.
    await page.waitForTimeout(1200);
    await snap(page, out, "menu");
    const more = await page
      .getByRole("button", { name: "More", exact: true })
      .locator("visible=true")
      .first()
      .boundingBox();
    if (more) {
      const at = { x: more.x + more.width / 2, y: more.y + more.height / 2 };
      await page.touchscreen.tap(at.x, at.y);
      await page.waitForTimeout(1200);
      await snap(page, out, "more");
      const panel = await page.locator('[role="dialog"]').last().boundingBox();
      r.note(
        `blocking touch listeners, More open: ${JSON.stringify(await blockingListeners(cdp, page))}`,
      );
      if (panel) {
        await drag(cdp, 195, panel.y + 120, panel.y + 600);
        const open = await page.locator('[role="dialog"]').count();
        r.ok(
          "a drag down on the More sheet's body closes it",
          open === 0,
          `${open} dialogs`,
        );
      } else r.fail("no More panel");
    } else r.fail("no More button");
  } else r.fail("no phone action button");

  const box = await page.locator("[data-detent-sheet]").boundingBox();
  if (box === null) {
    r.fail("no DetentSheet on /places");
    return;
  }
  r.ok(
    "starts at peek",
    (await detent(page)) === "peek",
    String(await detent(page)),
  );

  // Grabber up: peek → full (a long drag).
  await drag(cdp, 195, box.y + 10, 120);
  r.ok(
    "the grabber raises it",
    (await detent(page)) !== "peek",
    String(await detent(page)),
  );
  await snap(page, out, "raised");

  if ((await detent(page)) !== "full")
    await drag(
      cdp,
      195,
      (await page.locator("[data-detent-sheet]").boundingBox())!.y + 10,
      60,
    );
  r.ok("at full", (await detent(page)) === "full", String(await detent(page)));

  // At full, list at its top: a drag up scrolls the list.
  await drag(cdp, 195, 600, 300);
  const scrolled = (await bodyScroll(page)) ?? 0;
  r.ok(
    "at full a drag up scrolls the list",
    scrolled > 50 && (await detent(page)) === "full",
    `scrollTop ${scrolled}`,
  );
  // Scrolled: a drag down scrolls back, the sheet stays.
  await drag(cdp, 195, 400, 450, 6);
  r.ok(
    "scrolled, a drag down scrolls, sheet stays at full",
    (await detent(page)) === "full",
    String(await detent(page)),
  );
  // Back at the top: a drag down on the body lowers the sheet.
  await page.evaluate(() => {
    const body = document.querySelector("[data-detent-sheet]")
      ?.children[1] as HTMLElement;
    body.scrollTop = 0;
  });
  await drag(cdp, 195, 400, 700);
  r.ok(
    "at the list's top, a drag down on the body lowers it",
    (await detent(page)) !== "full",
    String(await detent(page)),
  );
  await snap(page, out, "lowered");

  // Sideways over the body: neither the sheet nor anything else moves it.
  const before = await detent(page);
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ x: 50, y: 700 }],
  });
  for (let i = 1; i <= 10; i++)
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [{ x: 50 + i * 20, y: 702 }],
    });
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
  await page.waitForTimeout(500);
  r.ok(
    "a sideways drag leaves the sheet where it rests",
    (await detent(page)) === before,
    `${before} → ${await detent(page)}`,
  );
});
await r.finish();
