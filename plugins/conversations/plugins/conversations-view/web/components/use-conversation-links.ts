import { conversationPane } from "@plugins/conversations/plugins/conversation-view/web";
import type { LinkTarget } from "@plugins/primitives/plugins/link-gesture/core";
import { loadRouteForConversation } from "@plugins/conversations/plugins/pane-restore/web";
import {
  useOpenPane,
  usePaneStore,
} from "@plugins/primitives/plugins/pane/web";
import { getEndpointErrorMessage } from "@plugins/infra/plugins/endpoints/web";
import { useCloseConversation } from "@plugins/conversations/plugins/close/web";
import { useToast } from "@plugins/shell/plugins/notifications/web";

/**
 * What the sidebar's conversations are drawn with, in the full list and in the
 * icon rail alike: the conversation active in THIS surface, where a row goes,
 * and the close a row offers.
 */
export function useConversationLinks(): {
  activeId: string | null;
  linkTo: (id: string) => LinkTarget;
  onCloseConversation: (id: string, e: React.MouseEvent) => Promise<void>;
} {
  const openPane = useOpenPane();
  const store = usePaneStore();
  const close = useCloseConversation();
  const toast = useToast();

  // Highlight the conversation active in THIS surface's route — not the
  // focused window's URL. A background/secondary visible surface reflects its
  // own route. The conversation pane can appear more than once in a route; the
  // last instance is the one in focus.
  const entries = conversationPane.useRouteEntries();
  const activeId = entries[entries.length - 1]?.params.convId ?? null;

  // Shown closed at click (the row leaves the live list at once); a refusal
  // puts it back and says so. Answers at once, so the button never spins
  // through the agent's stop.
  const handleCloseConversation = (
    id: string,
    e: React.MouseEvent,
  ): Promise<void> => {
    e.stopPropagation();
    close(id).catch((err: unknown) =>
      toast({
        type: "conversation-close-failed",
        category: "conversations",
        title: "Couldn't close the conversation",
        description: getEndpointErrorMessage(err),
        variant: "error",
      }),
    );
    return Promise.resolve();
  };

  // A row is a link: a plain click brings back the conversation's saved
  // layout (or opens it fresh), and a middle- / ⌘-click opens THAT SAME layout
  // in a new browser tab. An ⌥-click keeps what is on screen: the conversation
  // alone opens as a new column after the last one — a saved layout is a whole
  // route, so restoring it would replace the others.
  const linkTo = (id: string): LinkTarget => {
    const fresh = openPane.to(
      conversationPane,
      { convId: id },
      { mode: "root" },
    );
    return {
      open: (gesture) => {
        if (gesture.keepOthers) {
          fresh.open(gesture);
          return;
        }
        const result = loadRouteForConversation(id);
        // A saved layout the store refuses (a slot lacking a param its pane
        // now requires) opens the conversation fresh instead.
        if (
          result.kind !== "restored" ||
          result.slots.length <= 1 ||
          !store.restoreRoute(result.slots).ok
        ) {
          fresh.open(gesture);
        }
      },
      href: () => {
        const result = loadRouteForConversation(id);
        if (result.kind !== "restored" || result.slots.length <= 1)
          return fresh.href();
        const restored = store.restoredRouteUrl(result.slots);
        return restored.ok ? restored.url : fresh.href();
      },
    };
  };

  return { activeId, linkTo, onCloseConversation: handleCloseConversation };
}
