import { lintRuleCreator } from "@plugins/framework/plugins/tooling/plugins/lint/core";
import type { TSESTree } from "@typescript-eslint/utils";
import type { LintToolkit } from "@plugins/framework/plugins/tooling/plugins/lint/core";

const createRule = lintRuleCreator(import.meta.url);

/**
 * A focus indicator hand-written from Tailwind's `ring-*` / `outline-*`
 * utilities under a focus variant (`focus-visible:ring-2`,
 * `focus-within:ring-1`, `focus:outline-2`, `ring-offset-*`).
 *
 * `ring-*` is a box-shadow and an outline at offset ≥ 0 is drawn past the
 * border: both paint OUTSIDE the element's box, so any clipping ancestor (a
 * scroller, a sheet, a `region-line` bar) cuts them. The Wish field's ring lost
 * its top edge inside the phone sheet's scroller this way, and every other
 * hand-written halo has the same latent failure — it only shows once the
 * element lands flush against a clipping edge.
 *
 * The app's focus treatments are drawn INSIDE the box, so nothing can clip
 * them, and they read the input modality (no ring after a click):
 *
 *   - `focus-ring` / `focus-ring-within` / `focus-ring-from` — a control;
 *   - `focus-border` / `focus-border-within` — a text field (the quiet one: a
 *     field holds focus while you type, so it gets no ring at all).
 *
 * Tailwind's ring and outline utilities cannot be taken out of the class
 * language, so this is a guard. No flaw: the API (the focus-* utilities) is
 * right; the rule keeps the raw utilities from being used beside it.
 *
 * Zero widths (`focus-visible:ring-0`, `focus:outline-0`) turn an indicator
 * OFF and pass; so do `outline-none` / `outline-hidden` and colour-only tokens,
 * which draw nothing on their own.
 */

/** A ring of non-zero width: `ring`, `ring-2`, `ring-[3px]`. */
const RING_WIDTH = /^ring(-(?!0$)\d+|-\[\d[^\]]*\])?$/;
/** A ring offset of non-zero width: `ring-offset-2`, `ring-offset-[3px]`. */
const RING_OFFSET = /^ring-offset-((?!0$)\d+|\[\d[^\]]*\])$/;
/** An outline of non-zero width: `outline`, `outline-2`, `outline-[3px]`. */
const OUTLINE_WIDTH = /^outline(-(?!0$)\d+|-\[\d[^\]]*\])?$/;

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

export default function buildRule({
  collectTokens,
  baseClass,
  CLASS_ATTRS,
  CLASS_BUILDERS,
}: LintToolkit) {
  /**
   * Is `token` a focus halo? Any variant naming focus (`focus`,
   * `focus-visible`, `focus-within`, `group-focus-visible`,
   * `has-[:focus-visible]`, `[&:focus]`) over a ring / outline width.
   */
  function isFocusHalo(token: string): boolean {
    if (!variantPrefixes(token).some((v) => v.includes("focus"))) return false;
    const base = baseClass(token).replace(/^!+/, "").replace(/!+$/, "");
    return (
      RING_WIDTH.test(base) ||
      RING_OFFSET.test(base) ||
      OUTLINE_WIDTH.test(base)
    );
  }

  return createRule({
    name: "no-focus-halo",
    meta: {
      type: "problem",
      docs: {
        description:
          "Disallow hand-written focus indicators from ring-*/outline-* under a focus variant — they paint outside the box and any clipping ancestor cuts them. Use focus-ring(-within/-from) or focus-border(-within).",
      },
      schema: [],
      messages: {
        focusHalo:
          "`{{token}}` hand-writes a focus indicator. A ring is a box-shadow and an outline is drawn " +
          "past the border, so a scroller or any clipping ancestor cuts it. Use the app's treatment, " +
          "drawn inside the box: `focus-ring` (a control), `focus-ring-within` / `focus-ring-from` " +
          "(a wrapper), or `focus-border` / `focus-border-within` (a text field — no ring). " +
          "Last resort: // eslint-disable-next-line ui-kit/no-focus-halo -- <reason>.",
      },
    },
    defaultOptions: [],
    create(context) {
      function check(node: TSESTree.Node, tokens: Set<string>) {
        for (const token of tokens) {
          if (isFocusHalo(token)) {
            context.report({ node, messageId: "focusHalo", data: { token } });
            return;
          }
        }
      }
      return {
        JSXAttribute(node) {
          if (
            node.name.type !== "JSXIdentifier" ||
            !CLASS_ATTRS.test(node.name.name)
          )
            return;
          const tokens = new Set<string>();
          collectTokens(context.sourceCode, node.value, tokens);
          check(node, tokens);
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
          check(node, tokens);
        },
      };
    },
  });
}
