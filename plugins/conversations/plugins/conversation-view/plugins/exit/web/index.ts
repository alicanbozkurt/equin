import type { PluginDefinition } from "@plugins/framework/plugins/web-sdk/core";
import { ExitMenu } from "@plugins/conversations/plugins/conversation-view/plugins/exit-menu/web";
import { ExitItem } from "./components/exit-button";

export { useExitConversation } from "./internal/use-exit-conversation";

export default {
  description:
    "Exit-menu entry that closes the conversation without changing any task state; useExitConversation, the one way the browser sends that close — shown closed at click on every read.",
  contributions: [ExitMenu.Item({ id: "exit", component: ExitItem })],
} satisfies PluginDefinition;
