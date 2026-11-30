import type { StatusTone } from "@plugins/primitives/plugins/css/plugins/badge/core";

/**
 * A tone (badge/core's `StatusTone`, the status colour vocabulary) as a
 * colour. A chip takes its tone as its `variant` (`Badge` maps it the same way).
 *
 * A tone's paint on a dot-shaped element: filled, or a hollow ring.
 */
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
