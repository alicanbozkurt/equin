import type { PluginDefinition } from "@plugins/framework/plugins/web-sdk/core";

export { useAnchorAcrossResize } from "./use-anchor-across-resize";

export default {
  description:
    "useAnchorAcrossResize(box, anchorAttr): when `box` changes width (a sidebar resting as its icon rail, peeking, or back to full), every scroller inside it keeps the first marked element the reader saw at the same place on screen, instead of keeping its scroll offset in pixels while the content above re-lays out. A child of auto-scroll with no ui-kit import, so ui-kit's sidebar can use it without the cycle auto-scroll → ui-kit.",
  contributions: [],
} satisfies PluginDefinition;
