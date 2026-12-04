// Paste-as-plain-text (Ctrl/Cmd+Shift+V) lands the copied TEXT, never the
// copied blocks and never parsed markdown.
//
// The reported case: a block copied whole (bare-caret Cmd+C writes the
// `BLOCKS_MIME` forest) and pasted with Ctrl+Shift+V landed as a whole block
// after the line, exactly like Cmd+V. Phases:
//   A. Cmd+Shift+V as an ORDINARY paste (what macOS Chrome does with it: the
//      clipboard still carries the forest) — `ccccc` goes into the caret's line.
//   B. the browser's native "Paste and Match Style" (only `text/plain` reaches
//      the page) — the same.
//   C. multi-line markdown pasted as plain text stays literal: one plain
//      paragraph per line, `# H` keeping its `#`.
//
// The key is sent through CDP with an explicit editing command, because
// Playwright's keyboard maps no editing command to Shift+Meta+V.
//
// Usage: ./equin run plugins/page/plugins/editor/e2e/plain-paste-verify.ts
import type { Page } from "playwright";
import {
  report,
  withBrowser,
} from "@plugins/framework/plugins/tooling/plugins/e2e-harness/e2e";
import type { E2eScript } from "@plugins/framework/plugins/tooling/plugins/e2e-harness/core";
import {
  blockTexts,
  editableBlocks,
  openBlankPage,
} from "./support/blank-page";
import { typeLines } from "./support/type-lines";

export const e2e = {
  kind: "test",
  target: "build",
  writes: true,
  run: "auto",
} satisfies E2eScript;

const r = report();

/** Meta+Shift+V, running `command` as its default action. */
async function shiftPaste(
  page: Page,
  command: "paste" | "pasteAndMatchStyle",
): Promise<void> {
  const cdp = await page.context().newCDPSession(page);
  const key = {
    key: "v",
    code: "KeyV",
    windowsVirtualKeyCode: 86,
    modifiers: 4 | 8, // Meta | Shift
  };
  await cdp.send("Input.dispatchKeyEvent", {
    type: "keyDown",
    ...key,
    commands: [command],
  });
  await cdp.send("Input.dispatchKeyEvent", { type: "keyUp", ...key });
  await cdp.detach();
}

await withBrowser(async (h) => {
  const { context, page } = await h.session();
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await openBlankPage(page, { settleMs: 3000 });

  await typeLines(page, ["ccccc", "dddd", "eeee"], { trailingEnter: true });
  await page.waitForTimeout(2000); // the doc → data.text projection

  const block = (i: number) => editableBlocks(page).nth(i);

  // Bare-caret copy of "ccccc": the whole block, as a forest.
  await block(0).click();
  await page.keyboard.press("Meta+c");
  await page.waitForTimeout(300);

  // ---- A: Cmd+Shift+V as an ordinary paste ----------------------------------
  await block(1).click();
  await page.keyboard.press("End");
  await shiftPaste(page, "paste");
  await page.waitForTimeout(2000);
  r.eq(
    "A: plain paste of a copied block goes into the line",
    (await blockTexts(page)).slice(0, 4),
    ["ccccc", "ddddccccc", "eeee", ""],
  );

  // ---- B: native Paste and Match Style ----------------------------------------
  await block(2).click();
  await page.keyboard.press("End");
  await shiftPaste(page, "pasteAndMatchStyle");
  await page.waitForTimeout(2000);
  r.eq(
    "B: native plain paste goes into the line",
    (await blockTexts(page)).slice(0, 4),
    ["ccccc", "ddddccccc", "eeeeccccc", ""],
  );

  // ---- C: markdown stays literal --------------------------------------------
  await page.evaluate(() => navigator.clipboard.writeText("# H\n- b"));
  await editableBlocks(page).last().click();
  await shiftPaste(page, "paste");
  await page.waitForTimeout(2000);
  r.eq(
    "C: each line a literal plain paragraph",
    (await blockTexts(page)).slice(3),
    ["# H", "- b"],
  );
});
