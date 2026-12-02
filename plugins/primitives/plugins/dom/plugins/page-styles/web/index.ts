import type { PluginDefinition } from "@plugins/framework/plugins/web-sdk/core";

export {
  pageStylesApplied,
  usePageStylesApplied,
  whenPageStylesApplied,
} from "./internal/page-styles";

export default {
  description:
    "Whether the page's stylesheet applies yet. A composed page hides its content (display: none) behind STYLESHEET_PENDING_CLASS on <html> until its global stylesheet loads — a cold load, or a tab reloaded in the background for an update — and a computed style or layout read before then is not the page's (findScrollParent would answer the document). pageStylesApplied() reads it now, whenPageStylesApplied(fn) runs fn once it holds, usePageStylesApplied() re-renders once when it starts to: an effect that reads styles or layout at mount puts it in its deps and waits.",
  contributions: [],
} satisfies PluginDefinition;
