import { DropdownMenuItem } from "@plugins/primitives/plugins/css/plugins/ui-kit/web";
import { getEndpointErrorMessage } from "@plugins/infra/plugins/endpoints/web";
import {
  conversationName,
  type Conversation as ConversationRecord,
} from "@plugins/tasks/plugins/tasks-core/core";
import { useLiveConversation } from "@plugins/conversations/web";
import { useToast } from "@plugins/shell/plugins/notifications/web";
import { useHoldAndExit } from "../internal/use-hold-and-exit";
import { symbol } from "@plugins/ui/plugins/icons/core";
import { Icon } from "@plugins/ui/plugins/icons/web";

const pauseCircleIcon = symbol("pause-circle");

export function HoldAndExitItem({
  conversation,
}: {
  conversation: ConversationRecord;
}) {
  const live = useLiveConversation(conversation);
  const toast = useToast();
  // Shown closed at click; no success notification: the user saw it held
  // and closed. A refusal puts the conversation back as it was and says so.
  const hold = useHoldAndExit();
  const failed = (err: unknown) =>
      toast({
        type: "conversation",
        category: "conversations",
        title: "Hold & Close failed",
        description: "",
        subjectId: conversation.id,
        subjectName: conversationName(conversation),
      detail: getEndpointErrorMessage(err),
        variant: "error",
    });

  // Closing stops the agent, which needs the computer: on a host without
  // it (the demo) the entry is disabled and says why.
  const disabled =
    !hold.available ||
    live.status === "gone" ||
    live.status === "done" ||
    live.status === "starting";

  return (
    <DropdownMenuItem
      disabled={disabled}
      title={hold.available ? undefined : hold.message}
      onClick={() => {
        if (hold.available) hold.close(conversation.id).catch(failed);
      }}
    >
      <Icon icon={pauseCircleIcon} className="size-4" />
      Hold & Close
    </DropdownMenuItem>
  );
}
