import {
  registerTokenFamilySource,
  type TokenFamily,
} from "@plugins/primitives/plugins/text-editor/plugins/token-extension/web";
import { inlineChipExtension } from "./inline-extension";
import { subscribeInlineChips } from "./inline-registry";
import { renderInlineChip } from "./render-inline-chip";

// Side-effect: teach every `TextEditor` and every read surface (`<Markdown>`)
// about the inline chips, so a token renders as the same chip while composing
// as it does once sent.
//
// A SOURCE, not a family: the chip set is itself a registry that fills in as
// the plugin tiers load, so what is registered here is the lookup, called
// afresh every time a host asks, and the chip registry's change signal.
//
// `"transcript"` is the surface of text addressed to an agent. The page
// editor asks for `"document"` (through active-data's bridge) and gets a
// different union.
let cached: { source: string; family: TokenFamily } | null = null;

registerTokenFamilySource(() => {
  const extension = inlineChipExtension("transcript");
  if (!extension) return [];
  // Stable while the union is: a host derives per family by identity.
  if (cached?.source !== extension.pattern.source) {
    cached = {
      source: extension.pattern.source,
      family: {
        extension,
        read: {
          kind: "token",
          layout: "inline",
          render: (_match, token) => renderInlineChip(token),
        },
      },
    };
  }
  return [cached.family];
}, subscribeInlineChips);
