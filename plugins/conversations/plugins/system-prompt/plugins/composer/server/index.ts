import type { ServerPluginDefinition } from "@plugins/framework/plugins/server-core/core";
import { conversationSystemPromptServed } from "./internal/compose";
import { systemPromptNoticeStale } from "./internal/tables";

export {
  composeSystemPromptAppend,
  forgetNotices,
  refreshSections,
} from "./internal/compose";
export type { SectionDelivery, SectionRefresh } from "./internal/compose";
export {
  _conversationSystemPromptTable,
  _systemPromptNoticeStaleTriggers,
  systemPromptNoticeStale,
} from "./internal/tables";
export type { SystemPromptNoticeStalePayload } from "./internal/tables";

export default {
  description:
    "Composes what equin appends to an agent's system prompt at a spawn: composeSystemPromptAppend (the preprompt, then every SystemPrompt.Section in id order inside <equin-context id>, a throwing section reported and replaced by a notice), which the launch and resume paths call right before the agent process starts; refreshSections (the sections a change picks — every one that follows the mandate, or one owner's own — rendered again: what each says now, or that one the process carried no longer applies), which a change notice sends a running agent — every picked one, or only those whose version differs from the one the agent follows. Records each part's size per conversation (conversations_ext_system_prompt), read by the context card through the lookup-only conversations.system-prompt collection, and which version of each section the agent follows (its system prompt's, or the latest change notice's still in its context: a notice outlives a respawn and is folded by a compaction — forgetNotices); a spawn under a notice carrying another version than its new system prompt emits conversations.system-prompt.notice-stale, so the current one is sent as a notice again. Apart from the section contribution so a contributor's closure does not carry the conversations table.",
  contributions: [...conversationSystemPromptServed.declare],
  register: [systemPromptNoticeStale],
} satisfies ServerPluginDefinition;
