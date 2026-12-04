import { useLive } from "@plugins/network/plugins/live/web";
import { conversationHistory } from "@plugins/conversations/plugins/all-conversations/core";
import { conversationPane } from "@plugins/conversations/plugins/conversation-view/web";
import type { IdReferentState } from "@plugins/ids/web";
import { rowOrStale } from "@plugins/network/plugins/live/web";
import { useConversationById } from "@plugins/conversations/web";
import { ConversationItem } from "@plugins/conversations/plugins/conversation-ui/plugins/item/web";
import {
  paneTarget,
  type PaneTarget,
} from "@plugins/primitives/plugins/pane/web";

/** A conversation is called by its own title, else its task's (a fresh one has none yet). */
function titleOf(row: { id: string; title: string | null; taskTitle: string }) {
  return row.title?.trim() || row.taskTitle.trim() || row.id;
}

/**
 * The conversation presenter's referent read: one point read of the
 * conversation history collection (every conversation, ended ones included).
 * A failed read keeps the row it last saw; with none, it is a failure — never
 * "missing", which nobody said.
 */
export function useConversationReferent(id: string): IdReferentState {
  const read = useLive(conversationHistory, { id });
  // The live conversation row, when it is one of the listed conversations:
  // the chip draws it as the inline conversation item (avatar, title, sys
  // badge, chips) — the conversation's own look, live.
  const live = rowOrStale(useConversationById(id));
  const label =
    live === undefined ? undefined : (
      <ConversationItem conv={live} layout="inline" />
    );
  if (read.status === "loading") return { status: "loading" };
  if (read.status === "error") {
    return read.stale
      ? { status: "found", title: titleOf(read.stale), label }
      : { status: "failed", error: read.error };
  }
  return read.found
    ? { status: "found", title: titleOf(read.row), label }
    : { status: "missing" };
}

/** A conversation's column. */
export function useConversationPane(id: string): PaneTarget {
  return paneTarget(conversationPane, { convId: id });
}
