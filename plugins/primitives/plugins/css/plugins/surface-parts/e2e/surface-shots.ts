// Captures a list of screens as a screenshot and the geometry of everything
// drawn on it: `<out>/<name>.png` and `<out>/geometry.json`. Run it on two
// deploys and compare the two `geometry.json` (`surface-diff.ts`): a change to
// a shared surface that claims to move nothing is checked by number first,
// then by eye. Read-only: it opens pages and unfolds section cards (a fold's
// state is kept in the browser profile, which is thrown away).
//
// The screens are a JSON file: an array of
//   { "name": "<file name>", "path": "/app/route", "expand"?: ["Card title"],
//     "scroll"?: 600, "at"?: [x, y], "reload"?: true, "css"?: "<rules>",
//     "force"?: { "key": "automations.catalog", "params"?: { … },
//                 "to": "loading" | "error" },
//     "request"?: { "url": "/api/resources/attachments.bytes",
//                   "to": "hold" | "fail" } }
// `css` is a stylesheet added to the page before the capture: what a theme
// value would draw (`[data-theme-scope] { --part-page-max-w: 100rem }`),
// without a build.
// `expand` names section cards to open before the capture, if they are shut;
// `scroll` scrolls the scroller under the point `at` (a screen of several
// columns has several), or without `at` the screen's longest scroller (a
// pinned toolbar, a windowed list); with `reload` the page is then reloaded,
// so the capture shows the offset the scroller kept. `force` puts one live
// read the loaded screen holds (its resource key and params) into its loading
// or failed state, in the page only (live-state's forceRead: the failure is
// typed as forced and files no report): a pane whose resolve
// guard already answered stays mounted and draws its own body's state, which
// no deploy shows on demand. A push for that read puts the value back, so the
// capture follows at once. Without `params`, the read is found by its key
// alone when the page holds one read of it (params a script cannot spell, a
// set derived from loaded data).
//
// `request` acts on the network instead, for a screen `force` cannot reach: a
// body that is replaced once its read lands (a player taking over its own
// loading pane) holds no read to force afterwards. Every request of that
// screen whose URL contains `url` is held back and never answered (`hold`:
// the screen stays in its first loading state) or answered 500 (`fail`: its
// failed state, after the client's own retries). The capture is then taken
// after a fixed wait, since such a screen never becomes ready. It reaches a
// read fetched over HTTP; one that arrives on the shared socket or in the
// boot snapshot is not held (use `force`). Find the URL in the page's own
// requests. Unlike `force`, the app cannot tell this from a real failure, so
// each such state files what a real one files on the deploy it opens, marked
// "(automated browser)": a slow page load for `hold`, a failed live read for
// `fail` (twice 2026-12-05 on main). Use it only for a state `force` cannot
// reach, and say in your report which reports the run filed.
//
// Usage:
//   ./equin run plugins/primitives/plugins/css/plugins/surface-parts/e2e/surface-shots.ts \
//     --states "$EQUIN_SCRATCH/states.json" --out "$EQUIN_SCRATCH/after"
//   … --url http://equin.localhost:<port> --out "$EQUIN_SCRATCH/before"   (main)

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import type { Page } from "playwright";
import { z } from "zod";
import {
  arg,
  numArg,
  pathUrl,
  withBrowser,
} from "@plugins/framework/plugins/tooling/plugins/e2e-harness/e2e";
import { waitForScreenReady } from "@plugins/framework/plugins/tooling/plugins/e2e-harness/plugins/page-ready/core";
import type { E2eScript } from "@plugins/framework/plugins/tooling/plugins/e2e-harness/core";

export const e2e = {
  kind: "tool",
  target: "build",
  writes: false,
  run: {
    manual: ["arguments"],
    why: "Needs a list of screens with ids that exist on the deploy it opens.",
  },
} satisfies E2eScript;

const stateSchema = z.object({
  name: z.string(),
  path: z.string(),
  expand: z.array(z.string()).optional(),
  /** Scroll down by this many px: the scroller under `at`, else the longest. */
  scroll: z.number().optional(),
  /** A viewport point inside the scroller `scroll` is for. */
  at: z.tuple([z.number(), z.number()]).optional(),
  /** A stylesheet added to the page before the capture (a what-if value). */
  css: z.string().optional(),
  /** After scrolling, reload the page: the capture shows the offset it kept. */
  reload: z.boolean().optional(),
  /** Put one loaded live read into its loading or failed state, in the page. */
  force: z
    .object({
      key: z.string(),
      params: z.record(z.string(), z.string()).optional(),
      to: z.enum(["loading", "error"]),
    })
    .optional(),
  /** Hold back or fail every request whose URL contains `url`, for this screen. */
  request: z
    .object({ url: z.string().min(1), to: z.enum(["hold", "fail"]) })
    .optional(),
});

const out = arg("out", "");
const statesFile = arg("states", "");
if (out === "" || statesFile === "")
  throw new Error("surface-shots: --out and --states are required");
const width = numArg("width", 1400);
const height = numArg("height", 900);
const states = z
  .array(stateSchema)
  .parse(JSON.parse(readFileSync(statesFile, "utf8")));
mkdirSync(out, { recursive: true });

/** One drawn box: what it is, then left, top, width, height (to half a px). */
type Box = [string, number, number, number, number];

/**
 * Every text-bearing element and control drawn, and every pane part's own
 * boxes (named with the offset it is scrolled by), in DOM order.
 */
async function geometry(page: Page): Promise<Box[]> {
  return page.evaluate(() => {
    const boxes: [string, number, number, number, number][] = [];
    const half = (v: number) => Math.round(v * 2) / 2;
    for (const el of document.querySelectorAll(
      "button,a,img,input,textarea,span,div,p,li,strong,h1,h2,h3,section",
    )) {
      const own = [...el.childNodes]
        .filter((n) => n.nodeType === 3 && (n.textContent ?? "").trim() !== "")
        .map((n) => (n.textContent ?? "").trim())
        .join(" ");
      const control = /^(BUTTON|A|IMG|INPUT|TEXTAREA)$/.test(el.tagName);
      // A pane part's own boxes (the surface, its scroller, its region) are
      // recorded whatever they hold: they are what a surface change moves.
      const part = [...el.classList].find((c) =>
        /^part-(pane|scroll|region)$/.test(c),
      );
      if (part !== undefined && el.closest(".part-pane") !== null) {
        const r = el.getBoundingClientRect();
        boxes.push([
          `PART|${part}|${Math.round(el.scrollTop)}`,
          half(r.left),
          half(r.top),
          half(r.width),
          half(r.height),
        ]);
        // Text the part holds itself is still recorded below.
        if (own === "") continue;
      }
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

/**
 * Put one live read the page holds into its loading or failed state, through
 * live-state's own entry for automated pages (`NotificationsClient.forceRead`,
 * installed as `window.__equinForceLiveRead`). Nothing is sent to the server,
 * and the forced failure is typed as deliberate, so it files no report.
 */
async function forceRead(
  page: Page,
  key: string,
  params: Record<string, string> | undefined,
  to: "loading" | "error",
): Promise<void> {
  const problem = await page.evaluate(
    ({ key, params, to }) => {
      const entry = (window as unknown as Record<string, unknown>)
        .__equinForceLiveRead;
      if (typeof entry !== "function")
        return "the page has no forced-read entry (not an automated page, or a build before it)";
      try {
        (entry as (k: string, p: unknown, t: string) => void)(key, params, to);
        return null;
      } catch (err) {
        return err instanceof Error ? err.message : String(err);
      }
    },
    { key, params, to },
  );
  if (problem !== null)
    throw new Error(`force ${key} ${JSON.stringify(params ?? {})}: ${problem}`);
}

const geometryByState: Record<string, Box[]> = {};
const failed: string[] = [];

await withBrowser(async (h) => {
  const { page } = await h.session({
    viewport: { width, height },
    colorScheme: "light",
  });

  for (const state of states) {
    try {
      // The previous screen's interception does not reach this one.
      await page.unrouteAll({ behavior: "ignoreErrors" });
      const request = state.request;
      if (request !== undefined) {
        await page.route(
          (url) => url.href.includes(request.url),
          request.to === "hold"
            ? // Never answered: the read stays pending while the page lives.
              () => undefined
            : (route) =>
                route.fulfill({
                  status: 500,
                  contentType: "application/json",
                  body: JSON.stringify({ error: "failed by surface-shots" }),
                }),
        );
        // Not the `load` event: a held image, stylesheet or script would
        // keep it from ever firing.
        await page.goto(pathUrl(state.path), { waitUntil: "domcontentloaded" });
        // Such a screen never becomes ready: a fixed wait, past boot, and
        // past the client's retries before it draws a failure.
        await page.waitForTimeout(request.to === "hold" ? 9000 : 20000);
      } else {
        await page.goto(pathUrl(state.path));
        await waitForScreenReady(page);
        await page.waitForTimeout(1500);
      }
      for (const title of state.expand ?? []) {
        const trigger = page
          .locator('[aria-expanded="false"]')
          .filter({ hasText: title })
          .first();
        if ((await trigger.count()) > 0) {
          await trigger.click();
          await page.waitForTimeout(700);
        }
      }
      // A capture is of the app, not of what is said over it: toasts and
      // hints are taken off the picture (hidden, not dismissed), and the
      // pointer is parked so no row is lit.
      await page.addStyleTag({
        content:
          "[data-sonner-toaster], .hint-toast { visibility: hidden !important; }",
      });
      await page.evaluate(() => {
        for (const b of document.querySelectorAll("button")) {
          if ((b.textContent ?? "").trim().startsWith("Dismiss all"))
            b.style.visibility = "hidden";
        }
      });
      // Opening a card scrolls it into view by however much stands above it:
      // every scroller goes back to its top, so both deploys are captured at
      // one offset.
      await page.evaluate(() => {
        for (const el of document.querySelectorAll("*")) {
          if (el.scrollTop !== 0) el.scrollTop = 0;
        }
      });
      if (state.scroll !== undefined) {
        const scrolled = await page.evaluate(
          ({ px, at }) => {
            const scrolls = (el: Element) => {
              const overflowY = getComputedStyle(el).overflowY;
              return (
                el.scrollHeight > el.clientHeight &&
                (overflowY === "auto" || overflowY === "scroll")
              );
            };
            let target: Element | null = null;
            if (at !== undefined) {
              target = document.elementFromPoint(at[0], at[1]);
              while (target !== null && !scrolls(target))
                target = target.parentElement;
            } else {
              let room = 0;
              for (const el of document.querySelectorAll("*")) {
                const more = el.scrollHeight - el.clientHeight;
                if (more > room && scrolls(el)) {
                  target = el;
                  room = more;
                }
              }
            }
            if (target === null) return false;
            target.scrollTop = px;
            return true;
          },
          { px: state.scroll, at: state.at },
        );
        if (!scrolled)
          throw new Error(`no scroller to scroll for "${state.name}"`);
        if (state.reload === true) {
          // The offset is kept a moment after the scroll settles.
          await page.waitForTimeout(1500);
          await page.reload();
          await waitForScreenReady(page);
          await page.waitForTimeout(1500);
          await page.addStyleTag({
            content:
              "[data-sonner-toaster], .hint-toast { visibility: hidden !important; }",
          });
        }
      }
      if (state.css !== undefined)
        await page.addStyleTag({ content: state.css });
      await page.mouse.move(1, 1);
      await page.waitForTimeout(800);
      if (state.force !== undefined) {
        await forceRead(
          page,
          state.force.key,
          state.force.params,
          state.force.to,
        );
        // Past a loading state's delay before it shows.
        await page.waitForTimeout(500);
      }
      const boxes = await geometry(page);
      geometryByState[state.name] = boxes;
      await page.screenshot({ path: `${out}/${state.name}.png` });
      console.log(`shot: ${state.name} (${boxes.length} boxes)`);
    } catch (err) {
      failed.push(state.name);
      console.log(
        `FAILED: ${state.name}: ${String(err instanceof Error ? err.message : err).split("\n")[0]}`,
      );
    }
  }
});

writeFileSync(`${out}/geometry.json`, JSON.stringify(geometryByState, null, 1));
console.log(`wrote ${out}/geometry.json`);
if (failed.length > 0) {
  console.log(`failed states: ${failed.join(", ")}`);
  process.exitCode = 1;
}
