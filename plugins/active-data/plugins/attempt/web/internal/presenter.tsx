import { mapRow, rowOrStale, useLive } from "@plugins/network/plugins/live/web";
import {
  foldResource,
  mapResource,
  useCombinedResources,
  type ResourceResult,
} from "@plugins/network/plugins/live/plugins/live-state/web";
import type { IdReferentState } from "@plugins/ids/web";
import {
  paneTarget,
  type PaneTarget,
} from "@plugins/primitives/plugins/pane/web";
import { StatusDot } from "@plugins/primitives/plugins/css/plugins/status-dot/web";
import { conversationPane } from "@plugins/conversations/plugins/conversation-view/web";
import { attemptPane } from "@plugins/tasks/plugins/attempt-view/web";
import {
  attemptRows,
  taskRows,
  type AttemptWithConversations,
  type ConversationSummary,
  type TaskRow,
} from "@plugins/tasks/plugins/tasks-core/core";
import { ATTEMPT_STATUS_META } from "@plugins/tasks/plugins/attempt-status/web";

// The dot tint and its wording come from attempt-status, the one owner of
// AttemptStatus display metadata. This chip used to author its own map, which
// had drifted: it painted `pushed` as success and `completed` as categorical-5
// while the badge painted them info and success — so the same attempt told two
// different stories depending on which surface you were looking at.

/** The conversation the attempt was launched with — the earliest one. */
function firstConversation(
  attempt: AttemptWithConversations,
): ConversationSummary | undefined {
  let first: ConversationSummary | undefined;
  for (const c of attempt.conversations) {
    if (!first || c.createdAt < first.createdAt) first = c;
  }
  return first;
}

/**
 * The attempt and its task's row, both live point reads — the chip names one
 * attempt and one task, it needs neither whole set. The ready arm is `null`
 * for an attempt that does not exist; `task` is `null` for a task the list no
 * longer holds.
 */
function useAttemptWithTask(attemptId: string): ResourceResult<{
  attempt: AttemptWithConversations;
  task: TaskRow | null;
} | null> {
  const read = useLive(attemptRows, { id: attemptId });
  const attempt = mapRow(read, (row) => row);
  const task = mapRow(
    useLive(taskRows, { id: rowOrStale(read)?.taskId ?? null }),
    (row) => row,
  );
  return mapResource(
    useCombinedResources({ attempt, task }),
    ({ attempt: row, task: taskRow }) =>
      row ? { attempt: row, task: taskRow } : null,
  );
}

/**
 * The attempt presenter's referent read — what the chip names it: its first
 * conversation's title, else its task's title, else the id itself; led by the
 * attempt's status dot, followed by its conversation count when it has more
 * than one.
 */
export function useAttemptReferent(attemptId: string): IdReferentState {
  const result = useAttemptWithTask(attemptId);
  return foldResource(result, {
    loading: (): IdReferentState => ({ status: "loading" }),
    error: (error): IdReferentState => ({ status: "failed", error }),
    ready: (found): IdReferentState => {
      if (!found) return { status: "missing" };
      const { attempt, task } = found;
      const title =
        firstConversation(attempt)?.title?.trim() ||
        task?.title.trim() ||
        attemptId;
      const count = attempt.conversations.length;
      return {
        status: "found",
        title,
        leading: <StatusDot tone={ATTEMPT_STATUS_META[attempt.status].tone} />,
        trailing:
          count > 1 ? (
            <span className="text-muted-foreground/70">{count}</span>
          ) : undefined,
      };
    },
  });
}

/**
 * The pane an attempt opens in: its first conversation — most attempts hold a
 * single one, so the chip goes straight to it instead of stopping at the
 * attempt pane's list of one — else the attempt pane. Until the attempt is
 * read (or when it is gone) it is the attempt pane, which answers both itself.
 * Either way a column to the right, like every other chip: opening the
 * attempt pane on the LEFT of a conversation is the conversation toolbar's
 * attempt-switch toggle alone.
 */
export function useAttemptPane(attemptId: string): PaneTarget {
  const attempt = rowOrStale(useLive(attemptRows, { id: attemptId }));
  const conv = attempt ? firstConversation(attempt) : undefined;
  return conv
    ? paneTarget(conversationPane, { convId: conv.id })
    : paneTarget(attemptPane, { attemptId });
}
