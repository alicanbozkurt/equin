// The tip "Ask equin": a floating side conversation for help with the app,
// from any app. In Pages, the hand opens the Wish popover, clicks Ask equin
// (the speech-bubble button in its header) instead of filing a task, and types
// a question about the page it is on into the card that opens over it; the
// help agent answers there, the page still in view.
//
//   ./equin run plugins/apps/plugins/website/plugins/pages/plugins/tips/e2e/ask-equin.ts --composition promo-film
//
// The take asks the REAL help agent (a read-only Claude run on the demo
// instance), so its answer is worded anew each take and takes as long as the
// agent does: the take holds, recording, until the answer is in. It leaves the
// help conversation in the demo's Agent Manager — `./equin promo-film seed`
// resets it. See this plugin's CLAUDE.md (Tip videos) for the flags and steps.

import type { E2eScript } from "@plugins/framework/plugins/tooling/plugins/e2e-harness/core";
import { tipVideo } from "./internal/tip-video";

export const e2e = {
  kind: "tool",
  target: { composition: "promo-film" },
  writes: true,
  run: {
    manual: ["heavy"],
    why: "Records and renders one tip's video (minutes of frame-by-frame capture), asking the real help agent.",
  },
} satisfies E2eScript;

/** Music › Buying a piano: a page of the film's workspace (FILM_PAGES_OPENED.buying). */
const PAGE = "/pages/page/block-1792800000-film14";
/** The longest the take waits for the agent's answer, in film seconds. */
const MAX_ANSWER_WAIT_S = 20;
/** What the hand types: a question about the page it is on. */
const QUESTION = "Can agents edit this page?";
/**
 * How much faster than real time the agent's work plays (`Recorder.livePace`):
 * its ~10 s answer reads as ~3 s of the card working — long enough to see it
 * think, short enough for a tip.
 */
const AGENT_PACE = 3;
/** The card's text once the answer is in: well past the question and its header. */
const ANSWERED_CHARS = 250;

await tipVideo({
  slug: "ask-equin",
  path: PAGE,
  // Level with the header, left of the bar: the hand reaches the bar from the
  // left, never through the page outline's hover strip on the right edge.
  cursor: { x: 980, y: 30 },
  async prepare(page) {
    await page
      .locator("[data-health]")
      .waitFor({ state: "visible", timeout: 30_000 });
  },
  async script(r) {
    const page = r.page;
    // The action bar's health dot: hovered, the bar unfolds. (Pages draws its
    // outline as a floating action too, so the bar is located by its dot.)
    const bar = page.locator("[data-health]");
    const wishButton = page.getByRole("button", { name: "Wish", exact: true });
    const wish = page
      .locator('[data-slot="popover-content"]')
      .filter({ hasText: "Make a wish" });
    const askFromWish = wish.getByRole("button", { name: "Ask equin how to…" });
    const card = page.getByRole("dialog", { name: "Ask equin" });
    const field = card.getByRole("textbox");
    const send = card.getByRole("button", { name: "Ask", exact: true });

    // Unfold the bar and open the Wish; its header's Ask equin button asks
    // instead of filing a task.
    await r.move(bar);
    await r.hold(0.5);
    await r.click(wishButton);
    await r.hold(0.4);
    // The whole screen stays in view: the click up top opens the card in the
    // corner below, and both are seen.
    await r.click(askFromWish);
    await r.hold(0.8);

    // Only now in on the card, while the question is typed.
    await r.focus([card], { margin: 40, maxZoom: 1.7 });
    await r.click(field);
    await r.type(QUESTION, { cps: 18 });
    await r.hold(0.4);
    await r.click(send);

    // The card loads the new conversation (the page's own round trips, as
    // fast as in use) until the question shows in it, under the header.
    const question = card.getByText(QUESTION, { exact: true });
    for (let waited = 0; (await question.count()) < 2; waited += 1 / 30) {
      if (waited >= 3)
        throw new Error("ask-equin: the card never showed the question sent");
      await r.hold(1 / 30);
    }
    // Then the agent works on the server in real time, which the recording
    // would compress ~10×: its answer would land in a blink. Paced, its
    // updates reach the card as far apart as they came, ÷ AGENT_PACE.
    await r.livePace(AGENT_PACE);

    // The agent works (its steps show live in the card) until its answer is
    // in; the card grows upward with it.
    for (let waited = 0; ; waited += 0.5) {
      const chars = await card.evaluate(
        (el) => (el as HTMLElement).innerText.length,
      );
      if (chars >= ANSWERED_CHARS) break;
      if (waited >= MAX_ANSWER_WAIT_S)
        throw new Error(
          `ask-equin: no answer after ${MAX_ANSWER_WAIT_S} s of film (the card holds ${chars} characters)`,
        );
      await r.hold(0.5);
    }
    await r.livePace(null);
    await r.hold(0.8);
    // Out to the card and the page beside it: help, the page still in view.
    await r.focus([card], { margin: 32, maxZoom: 1.3 });
    await r.hold(3.5);
  },
});
