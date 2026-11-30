import type { BadgeVariant } from "@plugins/primitives/plugins/css/plugins/badge/core";

/**
 * The status colour vocabulary: what a status MEANS, never which colour it
 * wears. Every status table (task, attempt, conversation, shell, agent thread,
 * summary phase…) declares a tone per status, and only this module turns a
 * tone into a colour — so green cannot mean "done" on one surface and
 * "working" on the next.
 *
 * - `live` — something is running right now (an agent working, a shell
 *   running). Blue.
 * - `attention` — waiting on the user (a question, need action, held). Amber.
 * - `success` — finished well (done, completed, exit 0). Green.
 * - `failed` — finished badly. Red.
 * - `neutral` — at rest, nothing to report (blocked, attempted, unknown).
 * - `faint` — not started, or over and out of the way (new, closed, dropped).
 */
export type StatusTone =
  | "live"
  | "attention"
  | "success"
  | "failed"
  | "neutral"
  | "faint";

/** A tone's paint on a dot-shaped element: filled, or a hollow ring. */
export const STATUS_TONE_FILL: Record<StatusTone, string> = {
  live: "bg-info",
  attention: "bg-warning",
  success: "bg-success",
  failed: "bg-destructive",
  neutral: "bg-muted-foreground/60",
  faint: "bg-muted-foreground/40",
};

export const STATUS_TONE_RING: Record<StatusTone, string> = {
  live: "border-info",
  attention: "border-warning",
  success: "border-success",
  failed: "border-destructive",
  neutral: "border-muted-foreground",
  faint: "border-faint-foreground",
};

/** A tone's foreground colour, for an icon or a word carrying a status. */
export const STATUS_TONE_TEXT: Record<StatusTone, string> = {
  live: "text-info",
  attention: "text-warning",
  success: "text-success",
  failed: "text-destructive",
  neutral: "text-muted-foreground",
  faint: "text-muted-foreground/60",
};

/** A tone as a `Badge` variant, so a status chip and its dot cannot disagree. */
export const STATUS_TONE_BADGE: Record<StatusTone, BadgeVariant> = {
  live: "info",
  attention: "warning",
  success: "success",
  failed: "destructive",
  neutral: "muted",
  faint: "muted",
};
