import { text } from "drizzle-orm/pg-core";
import { defineTriggerEvent } from "@plugins/infra/plugins/events/server";
import { _conversations } from "@plugins/tasks/plugins/tasks-core/server";
import { defineExtension } from "@plugins/infra/plugins/entity-extensions/server";
import { conversationSystemPromptShape } from "@plugins/conversations/plugins/system-prompt/core";

// What equin appended to a conversation's system prompt at its last spawn
// (`conversationSystemPromptShape`): one row per conversation, rewritten by
// the composer at each spawn.
export const conversationSystemPromptExt = defineExtension(
  _conversations,
  "system_prompt",
  conversationSystemPromptShape,
  // Rows composed before `held` existed read as recording nothing.
  { columns: { held: { default: {} } } },
);
// Re-export the underlying pgTable so drizzle-kit's schema glob picks it up.
export const _conversationSystemPromptTable = conversationSystemPromptExt.table;

/**
 * Emitted by a spawn whose system prompt carries a section the agent does not
 * follow: an earlier change notice still in its conversation carries another
 * version of it, and a notice says it replaces the system prompt's section of
 * the same id. A subscriber sends the current version as a notice again
 * (`tasks/orchestration/mandate/change-notice`).
 */
export interface SystemPromptNoticeStalePayload {
  conversationId: string;
  [key: string]: unknown;
}

export const {
  event: systemPromptNoticeStale,
  table: _systemPromptNoticeStaleTriggers,
} = defineTriggerEvent<SystemPromptNoticeStalePayload>({
  name: "conversations.system-prompt.notice-stale",
  filters: {
    conversationId: text("conversation_id"),
  },
});
