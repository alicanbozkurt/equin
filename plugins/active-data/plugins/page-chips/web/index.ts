import type { PluginDefinition } from "@plugins/framework/plugins/web-sdk/core";
// Side-effect: the inline-chip union (primitives/text-editor/inline-chip), as a
// lazy source of the PAGE editor's block-text extensions — so an id written in a
// page block is a chip there too.
import "./internal/register-block-text-source";

export default {
  description:
    "The page editor's inline chips: registers the \"document\" inline-chip union (primitives/text-editor/inline-chip) as a lazy source of page/editor's block-text extensions, so an id written in a page block is the same chip it is in a conversation. Its own plugin so active-data, which every message renderer imports, does not depend on the page editor.",
  contributions: [],
} satisfies PluginDefinition;
