import { DropdownMenuItem } from "@plugins/primitives/plugins/css/plugins/ui-kit/web";
import { getEndpointErrorMessage } from "@plugins/infra/plugins/endpoints/web";
import {
  conversationName,
  type Conversation as ConversationRecord,
} from "@plugins/tasks/plugins/tasks-core/core";
import { useLiveConversation } from "@plugins/conversations/web";
import { useToast } from "@plugins/shell/plugins/notifications/web";
import { useExitConversation } from "../internal/use-exit-conversation";
import { symbol } from "@plugins/ui/plugins/icons/core";
import { Icon } from "@plugins/ui/plugins/icons/web";

const logoutIcon = symbol("logout");

export function ExitItem({
  conversation,
}: {
  conversation: ConversationRecord;
}) {
  const live = useLiveConversation(conversation);
  const toast = useToast();
  // Shown closed at click; no success notification: the user saw it close.
  // A refusal puts the conversation back as it was and says so.
  const exit = useExitConversation();
  const failed = (err: unknown) =>
      toast({
        type: "conversation",
        category: "conversations",
        title: "Close failed",
        description: "",
        subjectId: conversation.id,
        subjectName: conversationName(conversation),
      detail: getEndpointErrorMessage(err),
        variant: "error",
    });

  // Closing stops the agent, which needs the computer: on a host without
  // it (the demo) the entry is disabled and says why.
  const disabled =
    !exit.available ||
    live.status === "gone" ||
    live.status === "done" ||
    live.status === "starting";

  return (
    <DropdownMenuItem
      disabled={disabled}
      title={exit.available ? undefined : exit.message}
      onClick={() => {
        if (exit.available) exit.close(conversation.id).catch(failed);
      }}
    >
      <Icon icon={logoutIcon} className="size-4" />
      Close
    </DropdownMenuItem>
  );
}
