import type { PluginDefinition } from "@plugins/framework/plugins/web-sdk/core";

export { PaneChip, type PaneChipProps } from "./internal/pane-chip";

export default {
  description:
    "PaneChip — the chip that opens a pane beside the text holding it: LinkChip's props with a PaneTarget (paneTarget(pane, params)) instead of an activation, opened through usePaneToggle, so every such chip is marked current while its pane is open, closes it on a second click and opens the pane on its own on ⌘/middle-click. Optional afterOpen (close the popover it sits in).",
  contributions: [],
} satisfies PluginDefinition;
