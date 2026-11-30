// Scrubs the plugin system page (from the first app's chapter on) and names every scroll step where nothing
// moves: the picture (canvas pixels and labels) AND every chapter card stay
// put. Such a step reads as the end of the page, so the run fails on one.
//
// Usage:
//   ./equin run plugins/apps/plugins/website/plugins/pages/plugins/plugin-system/e2e/still-scroll.ts \
//     [--url <document url>] [--page <absolute url>] [--step 60]
//
// `--url` may point at the prototype's document URL; the page is read through
// selectors both share (a sticky card per span chapter, one canvas).

import {
  arg,
  numArg,
  pageUrl,
  withBrowser,
} from "@plugins/framework/plugins/tooling/plugins/e2e-harness/e2e";
import type { E2eScript } from "@plugins/framework/plugins/tooling/plugins/e2e-harness/core";

export const e2e = {
  kind: "test",
  target: "build",
  writes: false,
  run: {
    manual: ["heavy"],
    why: "Scrubs the page frame by frame for several minutes: run it after changing the picture's timeline.",
  },
} satisfies E2eScript;

const step = numArg("step", 60);
/** An absolute page to scrub instead (a prototype version served from disk, as a control). */
const page_ = arg("page");

await withBrowser(async (h) => {
  const { page } = await h.session({ viewport: { width: 1440, height: 900 } });
  // reduced motion holds the light still (no breathing, no band): only the scroll moves the picture
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(page_ ?? pageUrl("/about/plugin-system"));
  await page.waitForSelector("canvas");
  await page.waitForTimeout(3000);
  const result = await page.evaluate(async (stepPx) => {
    const canvas = document.querySelector("canvas")!;
    let sc: HTMLElement | null = canvas;
    while (
      sc &&
      !(
        sc.scrollHeight > sc.clientHeight + 10 &&
        getComputedStyle(sc).overflowY !== "visible"
      )
    )
      sc = sc.parentElement;
    const scroller = sc ?? (document.scrollingElement as HTMLElement);
    const c2 = document.createElement("canvas");
    c2.width = 160;
    c2.height = 100;
    const g = c2.getContext("2d", { willReadFrequently: true })!;
    const raf = () => new Promise((r) => requestAnimationFrame(r));
    const cards = [...document.querySelectorAll(".psys-card, .card")];
    const labels = [
      ...document.querySelectorAll(".psys-lbl, .lbl"),
    ] as HTMLElement[];
    const snap = async () => {
      for (let k = 0; k < 16; k++) await raf();
      g.drawImage(canvas, 0, 0, 160, 100);
      return {
        px: g.getImageData(0, 0, 160, 100).data,
        lbl: labels.map((e) => e.style.opacity + e.style.transform).join(),
        // what the reader sees of the cards: those on screen, and where
        cards: cards
          .map((c, i) => [i, c.getBoundingClientRect()] as const)
          .filter(([, r]) => r.bottom > 0 && r.top < innerHeight)
          .map(([i, r]) => `${i}@${Math.round(r.top)}`)
          .join(),
        card: cards.findIndex((c) => {
          const r = c.getBoundingClientRect();
          return r.bottom > 0 && r.top < innerHeight;
        }),
      };
    };
    const still: { y: number; card: number; where: string }[] = [];
    // from the first app's card to the last card: where the picture plays the most between cards
    const at = (i: number) =>
      cards[i]!.getBoundingClientRect().top -
      scroller.getBoundingClientRect().top +
      scroller.scrollTop;
    const start = Math.max(0, Math.round(at(3) - scroller.clientHeight * 0.5));
    const end = Math.round(at(cards.length - 1) - scroller.clientHeight * 0.5);
    let prev = null as Awaited<ReturnType<typeof snap>> | null;
    for (let y = start; y <= end; y += stepPx) {
      scroller.scrollTop = y;
      const cur = await snap();
      if (prev) {
        let d = 0;
        for (let j = 0; j < cur.px.length; j += 4)
          d +=
            Math.abs(cur.px[j]! - prev.px[j]!) +
            Math.abs(cur.px[j + 2]! - prev.px[j + 2]!);
        if (d < 300 && cur.lbl === prev.lbl && cur.cards === prev.cards) {
          // where in its step the card on screen is: how far through the step's scroll
          const st = cards[cur.card]?.parentElement;
          const r = st?.getBoundingClientRect();
          const where = r
            ? `step top ${Math.round(r.top)}px, bottom ${Math.round(r.bottom)}px, card top ${Math.round(cards[cur.card]!.getBoundingClientRect().top)}px`
            : "";
          still.push({ y, card: cur.card, where });
        }
      }
      prev = cur;
    }
    return { start, end, screen: scroller.clientHeight, still };
  }, step);
  console.log(
    `${page.url()}: scrolled ${result.start}…${result.end} (screen ${result.screen}) by ${step}px`,
  );
  for (const s of result.still)
    console.log(`STILL at ${s.y}px (card ${s.card} on screen: ${s.where})`);
  if (result.still.length)
    throw new Error(`${result.still.length} still scroll step(s)`);
  console.log("no still step");
});
