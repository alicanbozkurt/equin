import { defineFoldCheck } from "@plugins/framework/plugins/tooling/plugins/checks/core";
import {
  outsideRingCssFold,
  type OutsideRingSite,
} from "./no-outside-ring-css.scan";

/**
 * No plugin stylesheet draws a ring outside its element's box: a zero-blur
 * spread `box-shadow` (`0 0 0 2px <colour>`), an outline at an offset that is
 * not negative, or an `@apply` of an outside Tailwind ring. The stylesheet
 * half of `ui-kit/no-outside-ring` (which reads script), over the same
 * classifier (`core/outside-ring.ts`).
 *
 * Such a ring is painted past the border, so a clipping ancestor (a scroller,
 * a card with `overflow: hidden`, a sheet) or an opaque sibling cuts it, and
 * it only shows once the element lands flush against that edge: the tips
 * card's focus ring, the player dial's needle ring (task-1796415288-bnt37m),
 * the Prototypes gallery's hover ring.
 *
 * No flaw: CSS itself has outside rings, so the stylesheet cannot be made
 * unable to write one; this guard keeps them out beside the inside forms
 * (an `inset` shadow, a negative `outline-offset`, `focus-ring` /
 * `state-ring`). A syntax read cannot tell a cut ring from one nothing clips
 * (a floating panel, a glow on a free-standing control, a cut-out in the page
 * ground), so the plugin owning the stylesheet declares those in its
 * `exempt/index.ts`, with why nothing clips them.
 */

const CHECK_ID = "ui-kit:no-outside-ring-css";

function describe(s: OutsideRingSite): string {
  return `${s.path}:${s.line} — ${s.text}`;
}

const check = defineFoldCheck<null, OutsideRingSite[], null>({
  id: CHECK_ID,
  // INPUT-KEYED: the verdict is a function of the listed files' bytes (each
  // folded file's blob is recorded through the recording file set) and of
  // the listing under plugins/ — both replayed on the next run.
  inputKeyed: true,
  description:
    "No plugin stylesheet draws a ring outside its box (a ring box-shadow, an outline at a non-negative offset, an @apply of an outside ring) — a scroller or any clipping ancestor cuts it",
  exemptable: {
    [CHECK_ID]:
      "draws a ring outside an element's box in a stylesheet, which nothing clips (a floating surface, a glow on a free-standing control, a cut-out in the page ground)",
  },
  context: () => null,
  files: (repo) => repo.under("plugins").filter((p) => p.endsWith(".css")),
  facts: () => null,
  fold: outsideRingCssFold,
  async verdict(sites, _inputs, ctx) {
    const exempt = await ctx.exempt(CHECK_ID);
    const offenders = sites.filter((s) => !exempt.skips(s.path));
    if (offenders.length === 0) return { ok: true };
    return {
      ok: false,
      message: `${offenders.length} ring(s) drawn outside the box in a stylesheet:\n    ${offenders.map(describe).join("\n    ")}`,
      hint:
        "A zero-blur spread box-shadow and an outline at an offset ≥ 0 paint past the border, so a scroller or any " +
        "clipping ancestor cuts them. Draw the ring inside: `box-shadow: inset 0 0 0 Npx <colour>`, or " +
        "`outline: Npx solid <colour>; outline-offset: -Npx` (or the `focus-ring` / `state-ring` utilities in markup). " +
        "When nothing can clip it (a floating panel, a glow on a free-standing control, a cut-out in the page ground), " +
        `the plugin owning the stylesheet declares it in its own \`exempt/index.ts\` (rule \`${CHECK_ID}\`, kind "sanctioned") with why nothing clips it.`,
    };
  },
});

export default check;
