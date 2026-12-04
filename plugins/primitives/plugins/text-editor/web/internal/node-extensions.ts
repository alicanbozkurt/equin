import type { InlineTokenExtension } from "@plugins/primitives/plugins/text-editor/plugins/token-extension/core";
import { tokenFamilies } from "@plugins/primitives/plugins/text-editor/plugins/token-extension/web";

/**
 * An inline token family this editor knows about — the editor half of a
 * family registered with `token-extension/web`'s `registerTokenFamily`, whose
 * read half every read-only surface (`<Markdown>`) draws the same token with.
 * There is no way to register an editor-only family: that is what kept the
 * editor and the read surfaces from drifting apart.
 */
export type NodeExtension = InlineTokenExtension;

/**
 * Every registered family's editor half, sources expanded.
 *
 * Read at CALL time, never memoized: families register as the plugin tiers
 * load, and a snapshot taken too early silently under-reports — the token then
 * renders as plain characters with nothing failing.
 */
export function getNodeExtensions(): readonly NodeExtension[] {
  return tokenFamilies().map((family) => family.extension);
}
