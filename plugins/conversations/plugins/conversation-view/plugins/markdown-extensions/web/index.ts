import type { PluginDefinition } from "@plugins/framework/plugins/web-sdk/core";
import { MarkdownEnhancerSlot } from "@plugins/primitives/plugins/markdown/web";
import { FileLinksEnhancer } from "./internal/file-links-enhancer";
import { CodeEnhancer } from "./internal/code-enhancer";
import { ImgEnhancer } from "./internal/img-enhancer";
import { MarkdownExtensions } from "./slots";

export { MarkdownExtensions } from "./slots";
export type { WebLinkProps } from "./slots";

export default {
  description:
    "Conversation-scoped markdown enhancers: file-links, web links (drawn by the MarkdownExtensions.WebLink contribution — the Browser's, opening its web-page side pane, where the Browser ships — else a plain link opening the site in a new browser tab; a link to another equin namespace — a worktree's build, main — always opens in a new browser tab), inline code enhancements, and image proxying.",
  slots: MarkdownExtensions,
  contributions: [
    MarkdownEnhancerSlot({
      id: "file-links",
      stage: 10,
      Component: FileLinksEnhancer,
    }),
    MarkdownEnhancerSlot({
      id: "code-inline",
      stage: 20,
      Component: CodeEnhancer,
    }),
    MarkdownEnhancerSlot({
      id: "img-proxy",
      stage: 30,
      Component: ImgEnhancer,
    }),
  ],
} satisfies PluginDefinition;
