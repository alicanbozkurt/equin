// Keyboard dock: at the Phone size with the simulated keyboard on, focusing
// the conversation composer takes the keyboard's height off the app frame
// (#root) and the composer stays above it; blurring gives it back.
//
// Headless Chromium has no on-screen keyboard, so this drives the simulated
// one (viewport-insets' Simulated keyboard setting, 336px). It proves the
// frame and the dock follow --keyboard-inset — not what a real iOS / Android
// keyboard reports through visualViewport.
//
// Usage:
//   ./equin run plugins/primitives/plugins/dom/plugins/viewport-insets/e2e/keyboard-dock.ts \
//     --conv <conversation id> [--out <dir>]

import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  arg,
  boot,
  pathUrl,
  report,
  requireArg,
  snap,
  withBrowser,
} from "@plugins/framework/plugins/tooling/plugins/e2e-harness/e2e";
import type { E2eScript } from "@plugins/framework/plugins/tooling/plugins/e2e-harness/core";
import { deviceSize } from "@plugins/primitives/plugins/dom/plugins/device-sizes/core";
import { SIMULATED_KEYBOARD_HEIGHT } from "../core";

export const e2e = {
  kind: "test",
  target: "build",
  writes: false,
  run: {
    manual: ["arguments"],
    why: "Requires --conv: a conversation whose composer is shown.",
  },
} satisfies E2eScript;

const conv = requireArg(
  "conv",
  "keyboard-dock.ts --conv <conversation id> [--out <dir>]",
);
// Screenshots: `<out>-keyboard-down.png`, `<out>-keyboard-up.png` (no --out: a
// fresh temp dir, printed at the end).
const out =
  arg("out") ?? join(mkdtempSync(join(tmpdir(), "keyboard-dock-")), "shot");
const EDITOR = '[data-lexical-editor="true"]';
const DOCK = '[data-keyboard-dock="flow"]';
const phone = deviceSize("Phone");
const r = report("keyboard dock");

interface Geometry {
  inset: string;
  rootHeight: number;
  dockBottom: number;
  editorBottom: number;
}

await withBrowser(async (h) => {
  const { page } = await h.session({
    viewport: { width: phone.w, height: phone.h },
    touch: true,
    label: "phone",
  });
  const url = pathUrl(`/agents/c/${conv}`);
  await page.goto(url, { waitUntil: "domcontentloaded" });
  // The simulated keyboard is a page-wide local store (s:<owner>:).
  await page.evaluate((height) => {
    localStorage.setItem(
      "s:viewport-insets.keyboard-simulation:",
      JSON.stringify({ v: height, ts: Date.now() }),
    );
  }, SIMULATED_KEYBOARD_HEIGHT);
  try {
    await boot(page, url, {
      marker: EDITOR,
      settleMs: 1500,
      timeoutMs: 90_000,
    });

    const geometry = () =>
      page.evaluate(
        ({ editor, dock }): Geometry => {
          const root = document.getElementById("root")!;
          const ed = document.querySelector(editor)!;
          const dk = document.querySelector(dock)!;
          return {
            inset: getComputedStyle(root)
              .getPropertyValue("--keyboard-inset")
              .trim(),
            rootHeight: root.getBoundingClientRect().height,
            dockBottom: dk.getBoundingClientRect().bottom,
            editorBottom: ed.getBoundingClientRect().bottom,
          };
        },
        { editor: EDITOR, dock: DOCK },
      );

    // The composer takes focus on load, which raises the (simulated) keyboard
    // as a real one would: put it down first.
    const keyboardDown = async () => {
      await page.evaluate(() => (document.activeElement as HTMLElement).blur());
      await page.waitForFunction(
        () =>
          getComputedStyle(document.getElementById("root")!)
            .getPropertyValue("--keyboard-inset")
            .trim() === "0px",
        undefined,
        { timeout: 5000 },
      );
    };
    await keyboardDown();
    const before = await geometry();
    r.note(`keyboard down: ${JSON.stringify(before)}`);
    r.ok("keyboard down: inset 0", before.inset === "0px", before.inset);
    r.ok(
      "keyboard down: the frame fills the screen",
      Math.abs(before.rootHeight - phone.h) <= 1,
      `${before.rootHeight} vs ${phone.h}`,
    );
    r.ok(
      "keyboard down: the composer is the column's last block, at the bottom",
      before.dockBottom <= phone.h + 1 && before.dockBottom >= phone.h - 4,
      `dock bottom ${before.dockBottom}`,
    );
    await snap(page, out, "keyboard-down");

    await page.locator(EDITOR).first().focus();
    await page.waitForFunction(
      () =>
        getComputedStyle(document.getElementById("root")!)
          .getPropertyValue("--keyboard-inset")
          .trim() !== "0px",
      undefined,
      { timeout: 5000 },
    );
    await page.waitForTimeout(300);
    const up = await geometry();
    const keyboardTop = phone.h - SIMULATED_KEYBOARD_HEIGHT;
    r.note(`keyboard up: ${JSON.stringify(up)}`);
    r.ok(
      "keyboard up: inset is the keyboard's height",
      up.inset === `${SIMULATED_KEYBOARD_HEIGHT}px`,
      up.inset,
    );
    r.ok(
      "keyboard up: the frame ends at the keyboard",
      Math.abs(up.rootHeight - keyboardTop) <= 1,
      `${up.rootHeight} vs ${keyboardTop}`,
    );
    r.ok(
      "keyboard up: the composer sits on the keyboard's top edge",
      up.dockBottom <= keyboardTop + 1 && up.dockBottom >= keyboardTop - 4,
      `dock bottom ${up.dockBottom}, keyboard top ${keyboardTop}`,
    );
    r.ok(
      "keyboard up: the field being typed in is above the keyboard",
      up.editorBottom <= keyboardTop,
      `editor bottom ${up.editorBottom}`,
    );
    await snap(page, out, "keyboard-up");

    await keyboardDown();
    const after = await geometry();
    r.ok(
      "blurred: the frame fills the screen again",
      Math.abs(after.rootHeight - phone.h) <= 1,
      `${after.rootHeight}`,
    );
  } finally {
    // Off again, pass or fail: the store is per browser profile.
    await page.evaluate(() =>
      localStorage.removeItem("s:viewport-insets.keyboard-simulation:"),
    );
  }
});

r.note(`screenshots: ${out}-keyboard-*.png`);
await r.finish();
