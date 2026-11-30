import type { StatusTone } from "@plugins/primitives/plugins/css/plugins/status-dot/web";
import type { JobListStatus, JobProblem } from "./job-rows";

/**
 * How one Jobs status presents: its label and its status tone. The dot
 * (`<StatusDot tone>`), badge tint (`STATUS_TONE_BADGE`) and text colour
 * (`STATUS_TONE_TEXT`) all derive from the tone.
 */
export interface StatusMeta {
  label: string;
  tone: StatusTone;
}

/**
 * The single presentation of a job row's status, shared by the Queue and
 * History status columns, their filter options and the detail header — so a
 * dot and a badge for the same row cannot disagree.
 */
export const STATUS_META: Record<JobListStatus, StatusMeta> = {
  // Queued, not started yet.
  pending: { label: "Pending", tone: "faint" },
  running: { label: "Running", tone: "live" },
  // Failed once and waiting for its next attempt: worth a look.
  retrying: { label: "Retrying", tone: "attention" },
  dead: { label: "Dead", tone: "failed" },
  succeeded: { label: "Succeeded", tone: "success" },
  failed: { label: "Failed", tone: "failed" },
  suspended: { label: "Suspended", tone: "neutral" },
};

export const PROBLEM_LABEL: Record<JobProblem, string> = {
  "no-worker": "no worker",
  forfeited: "forfeited",
};
