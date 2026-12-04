import type { PluginDefinition } from "@plugins/framework/plugins/web-sdk/core";
import { Shell } from "@plugins/shell/web";
import { ConversationsSidebar } from "./components/conversations-sidebar";
import { ConversationsRail } from "./components/conversations-rail";
import { symbol } from "@plugins/ui/plugins/icons/core";

export default {
  description:
    "Sidebar list of all conversations. In the narrow sidebar's icon rail, every live conversation as its avatar wearing its status dot (running first, then starting, then waiting on you), the one open in this surface marked, each still opening as its row does.",
  contributions: [
    Shell.Sidebar({
      id: "conversations",
      title: "Conversations",
      icon: symbol("chat-bubble"),
      component: ConversationsSidebar,
      // In the icon rail: every live conversation as its status-dot avatar,
      // running first.
      rail: ConversationsRail,
      // This section fills the sidebar column and scrolls internally; keep that
      // bound in reorder edit mode so it doesn't overflow onto sibling sections.
      fill: true,
    }),
  ],
} satisfies PluginDefinition;
