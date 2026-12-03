import type { PluginDefinition } from "@plugins/framework/plugins/web-sdk/core";

export {
  StickyStack,
  StickyStackItem,
  StickyStackBranch,
  stickyStackTop,
  useStickyStackBelow,
  type StickyStackProps,
  type StickyStackItemProps,
  type StickyStackBranchProps,
} from "./internal/sticky-stack";

export default {
  description:
    "Sticky-stack layout primitive: <StickyStack>/<StickyStackItem> pin N sticky siblings sharing one containing block, siblings swap so only the current one shows, a nested item pins below its parent chain.",
  contributions: [],
} satisfies PluginDefinition;
