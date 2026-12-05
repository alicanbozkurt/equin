import type { PluginDefinition } from "@plugins/framework/plugins/web-sdk/core";
import { Shell } from "@plugins/shell/web";
import { ConversationsSidebar } from "./components/conversations-sidebar";
import { symbol } from "@plugins/ui/plugins/icons/core";

export default {
  description:
    "Sidebar list of all conversations. In the narrow sidebar's icon rail the same list (the DataView's rail form, its order, sections and folds kept): every conversation its avatar wearing its status dot, the one open in this surface marked, each still opening as its row does.",
  contributions: [
    Shell.Sidebar({
      id: "conversations",
      title: "Conversations",
      icon: symbol("chat-bubble"),
      // In the icon rail: the same DataView list, every conversation its
      // avatar wearing its status dot.
      component: ConversationsSidebar,
      rail: "cells",
      // This section fills the sidebar column and scrolls internally; keep that
      // bound in reorder edit mode so it doesn't overflow onto sibling sections.
      fill: true,
    }),
  ],
} satisfies PluginDefinition;
