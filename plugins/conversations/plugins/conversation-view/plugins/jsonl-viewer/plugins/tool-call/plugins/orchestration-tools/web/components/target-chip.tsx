import { IdChip } from "@plugins/active-data/plugins/id-chip/web";
import { Text } from "@plugins/primitives/plugins/css/plugins/text/web";

/** A task's chip (its live title and status, opens its detail). */
export function TaskChip({ taskId }: { taskId: string }) {
  return <IdChip id={taskId} />;
}

/** `message_agent`'s recipient, opening the conversation the message went to
 *  (beside this one): the conversation the tool's answer says it was sent to,
 *  else the conversation id it named. A task id (its latest conversation) the
 *  answer has not resolved yet — still running, or not sent — stays the task's
 *  chip. */
export function AgentChip({
  to,
  sentTo,
}: {
  to: string;
  /** The conversation the answer says the message was delivered to. */
  sentTo: string | undefined;
}) {
  const conversationId = sentTo ?? (to.startsWith("task-") ? null : to);
  if (conversationId === null) return <TaskChip taskId={to} />;
  return <IdChip id={conversationId} />;
}

/** The tool's refusal, in its own words. */
export function Refusal({ message }: { message: string }) {
  return (
    <Text
      as="p"
      variant="caption"
      className="text-destructive whitespace-pre-wrap"
    >
      {message}
    </Text>
  );
}
