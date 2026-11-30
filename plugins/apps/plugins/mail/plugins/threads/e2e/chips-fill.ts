// How long the rows ON SCREEN wait for their attachment names (the cache's
// thread enrichment, which reads the rows on screen first, at Gmail's idle
// pace).
//
//   ./equin run plugins/apps/plugins/mail/plugins/threads/e2e/chips-fill.ts \
//     [--view "With attachments"] [--scrolls 1] [--timeout-s 600]
//
// Opens /mail, switches to the view by its sidebar entry, and samples once a
// second, from the click: the rows on screen (`[data-row-key]` inside the
// viewport), and how many of them still show the pending paperclip
// ("Attachment names still to come" / "Reading attachment names…"). Done
// when no row on screen is pending. Then scrolls one screen down per
// `--scrolls` and times the newly shown rows the same way.
//
// Measures what the cache answers for the account as it is: run it on a
// worktree whose Mail cache has never read the view (a fresh fork: the mail
// tables are left out of forks) for the cold number. Prints counts only —
// never a subject, address or file name.

import {
  arg,
  DEFAULT_VIEWPORT,
  numArg,
  pathUrl,
  withBrowser,
} from "@plugins/framework/plugins/tooling/plugins/e2e-harness/e2e";
import type { E2eScript } from "@plugins/framework/plugins/tooling/plugins/e2e-harness/core";
import type { Page } from "playwright";

export const e2e = {
  kind: "tool",
  target: "build",
  writes: false,
  run: {
    manual: ["accounts", "timing"],
    why: "Times attachment names filling on a connected Gmail account (minutes).",
  },
} satisfies E2eScript;

const view = arg("view") ?? "With attachments";
const scrolls = numArg("scrolls", 1);
const timeoutMs = numArg("timeout-s", 600) * 1000;
/**
 * Scroll this many screens down as soon as the view's first rows land, and
 * time the rows shown THERE: what reading the rows on screen first is for
 * (in list order they would wait behind every row above them).
 */
const scrollAtOnce = numArg("scroll-at-once", 0);

type Sample = {
  visible: number;
  pending: number;
  reading: number;
  chips: number;
};

/** The rows on screen, and what their files say. */
function sampleRows(): Sample {
  const vh = window.innerHeight;
  let visible = 0;
  let pending = 0;
  let reading = 0;
  let chips = 0;
  for (const el of document.querySelectorAll<HTMLElement>("[data-row-key]")) {
    const r = el.getBoundingClientRect();
    if (r.height === 0 || r.bottom <= 0 || r.top >= vh) continue;
    if (el.hasAttribute("data-page-placeholder")) continue;
    visible++;
    // The pending paperclip's tooltip is its svg's <title>.
    const clip = el.querySelector('[aria-label="Has attachments"]');
    const title = clip?.querySelector("title")?.textContent ?? "";
    if (/still to come|Reading/.test(title)) pending++;
    if (/Reading/.test(title)) reading++;
    if (el.querySelector("a[target=_blank]")) chips++;
  }
  return { visible, pending, reading, chips };
}

/** The keys of the rows drawn, in order. */
function rowKeys(): string[] {
  return [...document.querySelectorAll("[data-row-key]")].map(
    (el) => el.getAttribute("data-row-key") ?? "",
  );
}

async function until(
  page: Page,
  label: string,
  t0 = Date.now(),
): Promise<number | null> {
  let last = "";
  for (;;) {
    const s = await page.evaluate(sampleRows);
    const at = Math.round((Date.now() - t0) / 1000);
    const line = `${s.visible} on screen, ${s.chips} with chips, ${s.pending} pending (${s.reading} reading now)`;
    if (line !== last) {
      console.log(`  ${label} +${at}s: ${line}`);
      last = line;
    }
    if (s.visible > 0 && s.pending === 0) return Date.now() - t0;
    if (Date.now() - t0 > timeoutMs) return null;
    await page.waitForTimeout(1000);
  }
}

await withBrowser(async (h) => {
  const context = await h.browser.newContext({
    viewport: { ...DEFAULT_VIEWPORT },
    colorScheme: "dark",
  });
  const page = await context.newPage();
  await page.goto(pathUrl("/mail"));
  await page.locator("[data-row-key]").first().waitFor({ timeout: 120_000 });
  const before = await page.evaluate(rowKeys);
  await page.getByText(view, { exact: true }).first().click();
  // The click is t0: the view's first page fills (cold: from Gmail), then
  // its rows are enriched. The DataView keeps the previous view's rows until
  // the new one's first page lands: wait for rows of its own.
  const t0 = Date.now();
  await page.waitForFunction(
    (prev) => {
      const keys = [...document.querySelectorAll("[data-row-key]")].map(
        (el) => el.getAttribute("data-row-key") ?? "",
      );
      return keys.length > 0 && keys.join() !== prev;
    },
    before.join(),
    { timeout: 180_000 },
  );
  console.log(
    `  ${view}: its first rows after ${Math.round((Date.now() - t0) / 1000)}s`,
  );
  for (let i = 0; i < scrollAtOnce; i++) {
    await page.mouse.move(
      DEFAULT_VIEWPORT.width / 2,
      DEFAULT_VIEWPORT.height / 2,
    );
    await page.mouse.wheel(0, DEFAULT_VIEWPORT.height * 0.9);
    // The next page loads (cold: from Gmail) as the list's tail comes on screen.
    await page.waitForTimeout(3000);
  }
  const t = await until(page, view, t0);
  console.log(
    t === null
      ? `${view}: rows on screen still pending after ${timeoutMs / 1000}s`
      : `${view}: every row on screen named its files ${Math.round(t / 1000)}s after the click`,
  );
  for (let i = 0; i < scrolls; i++) {
    await page.mouse.move(
      DEFAULT_VIEWPORT.width / 2,
      DEFAULT_VIEWPORT.height / 2,
    );
    await page.mouse.wheel(0, DEFAULT_VIEWPORT.height * 0.9);
    const ts = await until(page, `scroll ${i + 1}`);
    console.log(
      ts === null
        ? `scroll ${i + 1}: rows on screen still pending after ${timeoutMs / 1000}s`
        : `scroll ${i + 1}: every row on screen named its files ${Math.round(ts / 1000)}s after the scroll`,
    );
  }
  await context.close();
});
