import type { PluginDefinition } from "@plugins/framework/plugins/web-sdk/core";

export {
  familyRead,
  registerTokenFamily,
  registerTokenFamilySource,
  tokenFamilies,
  useTokenFamilies,
} from "./internal/families";
export type { TokenFamily, TokenFamilyRead } from "./internal/families";

export default {
  description:
    "The one registry of inline token families for text addressed to an agent: registerTokenFamily({ id, node, pattern, spansLines?, read }) — the editor half (pattern ⨯ node) and the REQUIRED read half (how every read-only surface draws the token, or `markup` for a delimiter its surrounding structure draws) registered together, so the TextEditor and <Markdown> read one set and cannot drift. tokenFamilies() reads it at call time; useTokenFamilies() is the same set for a render, re-rendering a read surface when a family arrives late.",
  contributions: [],
} satisfies PluginDefinition;
