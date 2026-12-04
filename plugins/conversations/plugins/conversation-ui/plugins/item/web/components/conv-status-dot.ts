import type { StatusDotPaint } from "@plugins/primitives/plugins/css/plugins/status-dot/web";
import type { ConversationStatus } from "@plugins/tasks/plugins/tasks-core/core";

/**
 * The conversation-status vocabulary as a dot: the one mapping every surface
 * that shows a conversation's status reads, so a sidebar row, a chip and an
 * avatar's presence overlay cannot disagree.
 *
 * Live states are FILLED — `working` live and moving (blue: the same colour
 * every running thing wears; green is reserved for finished-well; it spins
 * like a task in progress, or pulses on an avatar), `waiting` (on you)
 * attention. The others are HOLLOW rings: `starting` (not live yet) neutral,
 * `gone` (its process vanished) attention, `done` faint. Colours come from the
 * status tones (`status-dot`), never a class written here. Spread onto `<StatusDot>`; a surface drawing
 * its own dot element reads it through `statusDotPaintClass`.
 *
 * Its own module (not `conversation-item.tsx`) so the avatar fallback can read
 * it without the conversation-item ↔ slots import cycle.
 */
const CONV_STATUS_DOT: Record<ConversationStatus, StatusDotPaint> = {
  starting: { tone: "neutral", hollow: true },
  working: { tone: "live", moving: true },
  waiting: { tone: "attention" },
  gone: { tone: "attention", hollow: true },
  done: { tone: "faint", hollow: true },
};

/**
 * Unknown: the status reconciler could not check the row against the agent
 * (`statusUnverifiedSince`), so its status is only the last known one — a
 * filled neutral dot (the agent is up; what it is doing is not known), never the
 * live or attention tone that would claim it.
 */
const UNVERIFIED_DOT: StatusDotPaint = { tone: "neutral" };

/** What a conversation's status dot reads: the status, and whether it is verified. */
type ConvStatusFacts = {
  status: ConversationStatus;
  statusUnverifiedSince: Date | null;
};

/**
 * A conversation's dot. Takes the row, not the status alone, so no surface can
 * paint an unverified status as fact. `done` is final, whatever the mark.
 */
export function convStatusDot(conv: ConvStatusFacts): StatusDotPaint {
  if (conv.statusUnverifiedSince !== null && conv.status !== "done")
    return UNVERIFIED_DOT;
  return CONV_STATUS_DOT[conv.status];
}

/**
 * The dot of a bare status, for a surface whose row carries no verification
 * mark — the agents' launch rollup (`latestConversationStatus`). It cannot show
 * Unknown; a surface with the conversation row uses {@link convStatusDot}.
 */
export function convStatusOnlyDot(status: ConversationStatus): StatusDotPaint {
  return CONV_STATUS_DOT[status];
}

const CONV_STATUS_WORDS: Record<ConversationStatus, string> = {
  starting: "starting",
  working: "running",
  waiting: "waiting on you",
  gone: "disconnected",
  done: "closed",
};

/**
 * A conversation's dot in words — what a screen reader says where the dot is
 * only colour (a sidebar row names its conversation "title — running").
 * Read from the same facts as {@link convStatusDot}, so the words and the
 * colour cannot disagree: an unverified status is "status unknown", never the
 * last known one claimed as fact; `done` is final.
 */
export function convStatusWords(conv: ConvStatusFacts): string {
  if (conv.statusUnverifiedSince !== null && conv.status !== "done")
    return "status unknown";
  return CONV_STATUS_WORDS[conv.status];
}
