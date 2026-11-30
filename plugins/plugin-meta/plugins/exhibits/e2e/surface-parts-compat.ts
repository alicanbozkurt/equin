// Rail compatibility of surface parts (primitives/css/surface-parts), measured
// on the real components: the unmigrated DataView and a `Loading` skeleton
// keep their gutter in a new region, on both placements.
//
// The exhibit `exhibits/in-surface-parts` draws the same DataView (this
// plugin's list of exhibits) + skeleton
// four times per view type (list, table): in a bare pane body (what every
// DataView pane is today), in `Part.Pane layout="fill"`, in a `flow` body on
// `text`, and in a `flow` body inside a `Part.Full` (on `edge`). For each, the
// distance from the stage's left edge to where a row's text and the
// skeleton's label start must equal today's, and the right-hand distance
// from the row's box to the stage's right edge must too.
//
//   ./equin run plugins/plugin-meta/plugins/exhibits/e2e/surface-parts-compat.ts
import {
  pathUrl,
  report,
  withBrowser,
} from "@plugins/framework/plugins/tooling/plugins/e2e-harness/e2e";
import type { E2eScript } from "@plugins/framework/plugins/tooling/plugins/e2e-harness/core";

export const e2e = {
  kind: "test",
  target: "build",
  writes: false,
  run: "auto",
} satisfies E2eScript;

const VIEWS = ["list", "table"] as const;
const PLACEMENTS = ["fill", "text", "edge"] as const;

interface Measured {
  /** Stage left → the left of the first row's first text. */
  rowText: number;
  /** Stage left → the left of the skeleton's label. */
  skeleton: number;
  /** The row element's right edge → stage right. */
  rowEnd: number;
}

await withBrowser(async (h) => {
  const r = report("DataView and Loading in surface parts");
  const { page } = await h.session({
    viewport: { width: 760, height: 1400 },
    colorScheme: "dark",
  });
  await page.goto(
    pathUrl("/debug/exhibit-stage/exhibits/in-surface-parts;width=640"),
  );
  await page
    .locator('[data-stage="table-edge"] [data-row-key]')
    .first()
    .waitFor();
  await page.waitForTimeout(1000);

  const measured = await page.evaluate(() => {
    const out: Record<string, Measured | string> = {};
    // The left of the first text under `root` holding `text` (any text when
    // `text` is empty).
    const leftOfText = (root: Element, text: string): number | null => {
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n !== null; n = walker.nextNode()) {
        if (
          n.nodeValue !== null &&
          n.nodeValue.trim() !== "" &&
          n.nodeValue.includes(text)
        ) {
          const range = document.createRange();
          range.selectNodeContents(n);
          return range.getBoundingClientRect().left;
        }
      }
      return null;
    };
    for (const stage of document.querySelectorAll("[data-stage]")) {
      const name = stage.getAttribute("data-stage") ?? "";
      const box = stage.getBoundingClientRect();
      const row = stage.querySelector("[data-row-key]");
      const rowText = row === null ? null : leftOfText(row, "");
      const skeleton = leftOfText(stage, "Loading skeleton");
      if (row === null || rowText === null || skeleton === null) {
        out[name] = "a row, its text or the skeleton label was not found";
        continue;
      }
      out[name] = {
        rowText: Math.round((rowText - box.left) * 10) / 10,
        skeleton: Math.round((skeleton - box.left) * 10) / 10,
        rowEnd:
          Math.round((box.right - row.getBoundingClientRect().right) * 10) / 10,
      };
    }
    return out;
  });

  for (const view of VIEWS) {
    const today = measured[`${view}-today`];
    r.ok(
      `${view}: the bare pane body is measured`,
      typeof today === "object",
      JSON.stringify(today),
    );
    if (typeof today !== "object") continue;
    r.ok(
      `${view}: today's row text is inset from the pane edge`,
      today.rowText > 0 && today.skeleton > 0,
      JSON.stringify(today),
    );
    for (const placement of PLACEMENTS) {
      const got = measured[`${view}-${placement}`];
      r.ok(
        `${view} in ${placement}: row text, skeleton and row end where they are today`,
        typeof got === "object" &&
          Math.abs(got.rowText - today.rowText) <= 0.5 &&
          Math.abs(got.skeleton - today.skeleton) <= 0.5 &&
          Math.abs(got.rowEnd - today.rowEnd) <= 0.5,
        `today ${JSON.stringify(today)} · ${placement} ${JSON.stringify(got)}`,
      );
    }
  }
});
