import { lintRuleCreator } from "@plugins/framework/plugins/tooling/plugins/lint/core";
import type { TSESTree } from "@typescript-eslint/utils";
import type { LintToolkit } from "@plugins/framework/plugins/tooling/plugins/lint/core";

const createRule = lintRuleCreator(import.meta.url);

/**
 * A ring drawn OUTSIDE the element's box, hand-written from Tailwind's
 * `ring-*` / `ring-offset-*` / `outline-*` width utilities.
 *
 * `ring-*` is a box-shadow and an outline at offset ≥ 0 is drawn past the
 * border: both paint outside the box, so any clipping ancestor (a scroller, a
 * sheet, a `region-line` bar) cuts them. It only shows once the element lands
 * flush against a clipping edge. The Wish field's focus ring lost its top edge
 * in the phone sheet's scroller; a browser recording's failed-step ring lost
 * its top and bottom in its filmstrip's horizontal scroller.
 *
 * The app's rings are drawn INSIDE the box, so nothing can clip them:
 *
 *   - focus (any `focus*` variant): `focus-ring` / `focus-ring-within` /
 *     `focus-ring-from` (a control), `focus-border` / `focus-border-within`
 *     (a text field — no ring at all);
 *   - a state (selected, current, failed, active): `state-ring` /
 *     `state-ring-thin` with an `outline-<colour>`, plus `state-ring-gap` for a
 *     gap between the ring and the fill (app.css).
 *
 * Put the state ring on the box the user sees. A wrapper around a component
 * (`<span className="ring-2"><Thumbnail/></span>`) is not that box: the
 * component takes the state as a prop (`ViewerThumbnail marked`).
 *
 * Tailwind's ring and outline utilities cannot be taken out of the class
 * language, so this is a guard. No flaw: the API (the focus-* / state-ring
 * utilities) is right; the rule keeps the raw utilities from being used beside
 * it.
 *
 * Passes: zero widths (they turn a ring OFF), colour-only tokens,
 * `outline-none` / `outline-hidden`, an outline width with a negative
 * `-outline-offset-*` beside it (drawn inside), and a ring with `ring-inset`
 * beside it (an inset box-shadow). A ring on a pseudo-element or a child
 * (`after:ring-2`, `[&>img]:ring-1`) is judged like any other.
 */

/**
 * A ring of non-zero width: `ring-2`, `ring-[3px]`. The bare `ring` (1px) is
 * left out: as a class token it is indistinguishable from the word in a
 * variant map (`{ ring: … }`), and no site writes it.
 */
const RING_WIDTH = /^ring-((?!0$)\d+|\[\d[^\]]*\])$/;
/** A ring offset of non-zero width: `ring-offset-2`, `ring-offset-[3px]`. */
const RING_OFFSET = /^ring-offset-((?!0$)\d+|\[\d[^\]]*\])$/;
/**
 * An outline of non-zero width: `outline-2`, `outline-[3px]`. The bare
 * `outline` is left out: the token walk also harvests the button variant
 * `"outline"` (`buttonVariants({ variant: "outline" })`).
 */
const OUTLINE_WIDTH = /^outline-((?!0$)\d+|\[\d[^\]]*\])$/;
/** A negative outline offset: `-outline-offset-2`, `outline-offset-[-2px]`. */
const INSET_OUTLINE = /^(-outline-offset-\d+|outline-offset-\[-[^\]]+\])$/;

/** A token's variant prefixes, split on the `:`s outside `[…]` / `(…)`. */
function variantPrefixes(token: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < token.length; i++) {
    const ch = token[i];
    if (ch === "[" || ch === "(") depth++;
    else if (ch === "]" || ch === ")") depth--;
    else if (ch === ":" && depth === 0) {
      parts.push(token.slice(start, i));
      start = i + 1;
    }
  }
  return parts;
}

/** The utility under a token's variants, `!` important markers dropped. */
function utilityOf(token: string): string {
  const parts = variantPrefixes(token);
  const offset = parts.reduce((n, p) => n + p.length + 1, 0);
  return token.slice(offset).replace(/^!+/, "").replace(/!+$/, "");
}

export default function buildRule({
  collectTokens,
  CLASS_ATTRS,
  CLASS_BUILDERS,
}: LintToolkit) {
  function check(
    context: Parameters<ReturnType<typeof createRule>["create"]>[0],
    node: TSESTree.Node,
    tokens: Set<string>,
  ) {
    const utilities = [...tokens].map(utilityOf);
    const insetOutline = utilities.some((u) => INSET_OUTLINE.test(u));
    const insetRing = utilities.includes("ring-inset");
    for (const token of tokens) {
      const u = utilityOf(token);
      const outside =
        ((RING_WIDTH.test(u) || RING_OFFSET.test(u)) && !insetRing) ||
        (OUTLINE_WIDTH.test(u) && !insetOutline);
      if (!outside) continue;
      const focus = variantPrefixes(token).some((v) => v.includes("focus"));
      context.report({
        node,
        messageId: focus ? "focusHalo" : "stateHalo",
        data: { token },
      });
      return;
    }
  }

  return createRule({
    name: "no-outside-ring",
    meta: {
      type: "problem",
      docs: {
        description:
          "Disallow rings drawn outside the box from ring-*/ring-offset-*/outline-* widths — a scroller or any clipping ancestor cuts them. Use focus-ring(-within/-from) / focus-border(-within) for focus, state-ring(-thin) + outline-<colour> for a state.",
      },
      schema: [],
      messages: {
        focusHalo:
          "`{{token}}` hand-writes a focus indicator outside the box. A ring is a box-shadow and an " +
          "outline is drawn past the border, so a scroller or any clipping ancestor cuts it. Use the " +
          "app's treatment, drawn inside the box: `focus-ring` (a control), `focus-ring-within` / " +
          "`focus-ring-from` (a wrapper), or `focus-border` / `focus-border-within` (a text field — no ring). " +
          "Last resort: // eslint-disable-next-line ui-kit/no-outside-ring -- <reason>.",
        stateHalo:
          "`{{token}}` draws a ring outside the box. A ring is a box-shadow and an outline is drawn " +
          "past the border, so a scroller or any clipping ancestor cuts it. Mark a state (selected, " +
          "current, failed) with `state-ring` (2px) or `state-ring-thin` (1px) and an `outline-<colour>`, " +
          "drawn inside the box (`state-ring-gap` for a gap before the fill), on the box the user sees — " +
          "a component's own box through a prop, never a wrapper around it. " +
          "Last resort: // eslint-disable-next-line ui-kit/no-outside-ring -- <reason>.",
      },
    },
    defaultOptions: [],
    create(context) {
      return {
        JSXAttribute(node) {
          if (
            node.name.type !== "JSXIdentifier" ||
            !CLASS_ATTRS.test(node.name.name)
          )
            return;
          const tokens = new Set<string>();
          collectTokens(context.sourceCode, node.value, tokens);
          check(context, node, tokens);
        },
        CallExpression(node) {
          if (
            node.callee.type !== "Identifier" ||
            !CLASS_BUILDERS.has(node.callee.name)
          )
            return;
          const tokens = new Set<string>();
          for (const arg of node.arguments)
            collectTokens(context.sourceCode, arg, tokens);
          check(context, node, tokens);
        },
      };
    },
  });
}
