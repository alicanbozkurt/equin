import {
  paintClass,
  type BadgeVariant,
  type PaintClass,
} from "@plugins/primitives/plugins/css/plugins/badge/core";
import {
  STATUS_TONE_BADGE,
  type StatusTone,
} from "@plugins/primitives/plugins/css/plugins/status-dot/web";
import type { Phase } from "../../core";

export const PHASE_LABEL: Record<Phase, string> = {
  clarification_needed: "Clarification",
  design_review: "Design review",
  implementation_review: "Impl review",
  investigating: "Investigating",
  executing: "Executing",
  other: "Other",
};

/**
 * A phase's badge paint. The status phases are painted by their status tone
 * (`status-dot`'s vocabulary), as a badge variant: `clarification_needed` is
 * attention (amber — waiting on you), `investigating` and `executing` are live
 * (blue — the agent is working; green means finished-well everywhere),
 * `other` is neutral. The two review phases are categories, not statuses, so
 * they keep categorical hues.
 */
const PHASE_PAINT: Record<
  Phase,
  { tone: StatusTone } | { colorClass: PaintClass }
> = {
  clarification_needed: { tone: "attention" },
  design_review: {
    colorClass: paintClass(
      "bg-categorical-1/15 text-categorical-1 hover:bg-categorical-1/25",
    ),
  },
  implementation_review: {
    colorClass: paintClass(
      "bg-categorical-6/15 text-categorical-6 hover:bg-categorical-6/25",
    ),
  },
  investigating: { tone: "live" },
  executing: { tone: "live" },
  other: { tone: "neutral" },
};

/** The `Badge` props that paint `phase`: a tone's variant, or its hue. */
export function phaseBadgePaint(
  phase: Phase,
): { variant: BadgeVariant } | { colorClass: PaintClass } {
  const paint = PHASE_PAINT[phase];
  return "tone" in paint ? { variant: STATUS_TONE_BADGE[paint.tone] } : paint;
}
