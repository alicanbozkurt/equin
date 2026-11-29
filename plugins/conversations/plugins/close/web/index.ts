import type { PluginDefinition } from "@plugins/framework/plugins/web-sdk/core";

export { useCloseConversation } from "./internal/use-close-conversation";

export default {
  description:
    "Closing a conversation, web half: useCloseConversation, the one way the browser sends POST /api/conversations/:id/close — the conversation shown closed at click on every read (tasks-core's writeConversationClose), back as it was when the server refuses.",
} satisfies PluginDefinition;
