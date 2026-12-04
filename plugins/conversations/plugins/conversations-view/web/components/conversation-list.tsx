import { ConversationsSidebarDataView } from "@plugins/conversations/plugins/conversations-view/plugins/data-view/web";
import { useConversationLinks } from "./use-conversation-links";

export function ConversationList() {
  const { activeId, linkTo, onCloseConversation } = useConversationLinks();
  // The merged DataView surface owns its own full-height root, so it fills
  // the sidebar column directly — no extra wrapper needed.
  return (
    <ConversationsSidebarDataView
      activeId={activeId}
      linkTo={linkTo}
      onCloseConversation={onCloseConversation}
    />
  );
}
