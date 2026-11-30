import type { ToolViewProps } from "@plugins/conversations/plugins/conversation-view/plugins/jsonl-viewer/plugins/tool-call/core";
import type { TaskUpdateInput } from "../../core";
import { ToolCallCard } from "@plugins/conversations/plugins/conversation-view/plugins/jsonl-viewer/plugins/tool-call/web";
import { Badge } from "@plugins/primitives/plugins/css/plugins/badge/web";
import {
  STATUS_TONE_BADGE,
  type StatusTone,
} from "@plugins/primitives/plugins/css/plugins/status-dot/web";
import { Line } from "@plugins/primitives/plugins/css/plugins/line/web";
import { Text } from "@plugins/primitives/plugins/css/plugins/text/web";

// The status a TaskUpdate sets, by status tone: running is live, finished
// well success; any other (pending, deleted, …) is neutral.
function statusTone(status: string): StatusTone {
  switch (status) {
    case "in_progress":
      return "live";
    case "completed":
      return "success";
    default:
      return "neutral";
  }
}

export function TaskUpdateToolView({
  event,
  input,
}: ToolViewProps<TaskUpdateInput>) {
  const taskId = input.taskId ?? input.id;
  const summary =
    taskId || input.status ? (
      <Line as="span" className="gap-sm">
        {taskId && <span className="font-mono text-2xs">{taskId}</span>}
        {input.status && (
          <Badge variant={STATUS_TONE_BADGE[statusTone(input.status)]}>
            {input.status}
          </Badge>
        )}
      </Line>
    ) : undefined;

  return (
    <ToolCallCard event={event} summary={summary} defaultOpen={false}>
      {input.description && (
        <Text
          as="p"
          variant="caption"
          className="text-muted-foreground whitespace-pre-wrap"
        >
          {input.description}
        </Text>
      )}
      {event.result?.isError && (
        <Text as="p" variant="caption" className="text-destructive">
          {event.result.content}
        </Text>
      )}
    </ToolCallCard>
  );
}
