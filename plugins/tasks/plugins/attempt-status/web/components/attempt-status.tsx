import type { Attempt } from "@plugins/tasks/plugins/tasks-core/core";
import {
  Badge,
  formatStatusLabel,
} from "@plugins/primitives/plugins/css/plugins/badge/web";
import {
  STATUS_TONE_BADGE,
  type StatusTone,
} from "@plugins/primitives/plugins/css/plugins/status-dot/web";

/**
 * Single source of truth for Attempt status display metadata — the status TONE
 * the badge and the dot both derive from (`status-dot`'s vocabulary), so a chip
 * and a badge for the same attempt can never disagree about it, nor with any
 * other status in the app. Only the tones are authored — the label is the sentence-case of the status
 * key (`in_progress` → "In progress"), derived via `formatStatusLabel` so it
 * cannot drift from the house casing rule.
 *
 * NO STATUS EDITORIALISES. Each one names a fact the attempt's row proves
 * (invariant I6, `tasks-core/server/internal/views.ts`), so the styling reports
 * that fact and nothing more. Only the live arms (`in_progress`, `pushed`) and
 * `completed` earn colour — the rest recede, matching `task-status`'s "colour
 * is reserved for what is happening or needs action".
 *
 * In particular `closed` is NOT struck out or italicised. Its predecessor
 * `abandoned` was (`text-muted-foreground italic`), and that styling is exactly
 * what made an ordinary finished session — 1012 of them — read as dead work,
 * including sessions whose commits had landed on a commit the ledger cannot
 * attribute. A neutral end state gets neutral type.
 */
export const ATTEMPT_STATUS_META: Record<
  Attempt["status"],
  { tone: StatusTone }
> = {
  pending: { tone: "faint" },
  in_progress: { tone: "live" },
  pushed: { tone: "live" },
  completed: { tone: "success" },
  // The process is not running but the attempt is resumable (a `gone`
  // conversation, usually hibernation). Deliberately not attention-toned:
  // hibernating an idle pane is routine, and a tint here would cry wolf on it.
  dormant: { tone: "faint" },
  closed: { tone: "faint" },
};

/** The badge's wording, for surfaces that show the status as text (tooltips). */
export const attemptStatusLabel = (status: Attempt["status"]): string =>
  formatStatusLabel(status);

export function AttemptStatusBadge({ status }: { status: Attempt["status"] }) {
  return (
    <Badge variant={STATUS_TONE_BADGE[ATTEMPT_STATUS_META[status].tone]}>
      {formatStatusLabel(status)}
    </Badge>
  );
}
