import type { PluginDefinition } from "@plugins/framework/plugins/web-sdk/core";
import { MarkdownEnhancerSlot } from "@plugins/primitives/plugins/markdown/web";

export { ActiveData, codeTag } from "./slots";
export type {
  ActiveDataContribution,
  ActiveDataBlockContribution,
  ActiveDataCodeContribution,
} from "./slots";
export { claimPending, declined, claimed } from "./claim";
export type { CodeClaim, CodeResolver } from "./claim";
export {
  maskCode,
  useActiveDataSegments,
} from "./internal/segment-active-data";
export type { ActiveDataSegment } from "./internal/segment-active-data";
export { ActiveDataMarkdown } from "./internal/active-data-markdown";
export { useActiveDataLinkify } from "./internal/linkify-active-data";
export {
  ActiveDataIdentityProvider,
  useActiveDataIdentity,
} from "./internal/identity-context";
export type { ActiveDataIdentity } from "./internal/identity-context";
export { useActiveDataBinding } from "./internal/use-active-data-binding";
export type { ActiveDataBindingHandle } from "./internal/use-active-data-binding";

import { ActiveData as ActiveDataSlots } from "./slots";
import { ActiveDataMarkdownEnhancer } from "./internal/markdown-enhancer";

export default {
  collapsed: true,
  description:
    "Meta plugin for inline interactive widgets agents render via XML-like tags in assistant text. Sub-plugins contribute block (tag) and code (claimed code-span) renderers, and declare inline chips through primitives/text-editor/inline-chip; every message, prompt and description renders through <ActiveDataMarkdown> (agent voice: the tags are offers; user voice: a tag written back is drawn by its echo).",
  contributions: [
    MarkdownEnhancerSlot({
      id: "active-data",
      stage: 0,
      Component: ActiveDataMarkdownEnhancer,
    }),
  ],
  slots: ActiveDataSlots,
} satisfies PluginDefinition;
