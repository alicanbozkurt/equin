import { IconButton } from "@plugins/primitives/plugins/icon-button/web";
import { symbol } from "@plugins/ui/plugins/icons/core";
import { getEndpointErrorMessage } from "@plugins/infra/plugins/endpoints/web";
import { useToast } from "@plugins/shell/plugins/notifications/web";
import { useConversation } from "@plugins/conversations/web";
import { useEndThread } from "../internal/use-end-thread";

const closeIcon = symbol("close");

export interface EndThreadButtonProps {
  conversationId: string;
  /** After the close landed — the host clears the thread it was showing. */
  onEnded?: () => void;
}

/**
 * End (×): the user is finished with this thread — the `exit_clean` of the
 * UI, and the host's one way to put the thread away. Closes the conversation
 * and settles its task as `exit_clean` does (this plugin's `endThread`: a
 * scratch thread has no work to land, so its task ends `done` — never
 * dropped; the thread stays readable and a reply resumes it), then hands back
 * to the host through `onEnded`.
 *
 * Always there, so a thread is never left without a way out: pending until
 * the conversation's row has arrived, and once it is closed (`done`), gone or
 * deleted a click only hands back (disabled, "Ended", for a host without
 * `onEnded`: one that keeps the ended thread drawn). The thread reads closed
 * at click (the close is predicted on every read); `onEnded` runs once the
 * server holds it. A refusal is a toast, and the thread is back as it was.
 * Ending stops the agent, which needs the computer: on a host without it (the
 * demo) the button is disabled and its tooltip says why.
 */
export function EndThreadButton({
  conversationId,
  onEnded,
}: EndThreadButtonProps) {
  const row = useConversation(conversationId);
  const toast = useToast();
  const end = useEndThread();
  const failed = (err: unknown) =>
    toast({
      type: "conversation-close-failed",
      category: "conversations",
      title: "Couldn't end the thread",
      description: getEndpointErrorMessage(err),
      variant: "error",
    });
  if (row.status === "error") throw row.error;
  const ended =
    row.status === "ready" &&
    (row.data === null ||
      row.data.status === "done" ||
      row.data.status === "gone");
  if (ended) {
    // Nothing left to end: hand back to a host that puts the thread away; a
    // host that keeps it drawn (Done, a reply resumes it) has nothing to do.
    return onEnded === undefined ? (
      <IconButton
        icon={closeIcon}
        label="End thread"
        tooltip="Ended — reply to resume"
        disabled
      />
    ) : (
      <IconButton icon={closeIcon} label="Close" onClick={onEnded} />
    );
  }
  if (!end.available) {
    return (
      <IconButton
        icon={closeIcon}
        label="End thread"
        tooltip={end.message}
        disabled
      />
    );
  }
  return (
    <IconButton
      icon={closeIcon}
      label="End thread"
      tooltip="End — the agent stops and its task is done; reply to resume"
      loading={row.status !== "ready"}
      onClick={() => {
        end.close(conversationId).then(() => onEnded?.(), failed);
      }}
    />
  );
}
