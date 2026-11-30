import type { ReactElement } from "react";
import { Badge } from "@plugins/primitives/plugins/css/plugins/badge/web";
import {
  StatusDot,
  STATUS_TONE_BADGE,
  type StatusTone,
} from "@plugins/primitives/plugins/css/plugins/status-dot/web";
import { SITE_STATUSES, type SiteStatus } from "../internal/site-status";

/**
 * How each status reads: what it means (its tone — the dot's paint and the
 * pill's tint derive from it) and its words.
 */
export const SITE_STATUS_PRESENTATION: Record<
  SiteStatus,
  { tone: StatusTone; label: string }
> = {
  live: { tone: "success", label: "Live" },
  deploying: { tone: "live", label: "Deploying" },
  failed: { tone: "failed", label: "Failed" },
  "needs-approval": { tone: "attention", label: "Needs approval" },
  pending: { tone: "neutral", label: "Not deployed" },
};

/** The statuses as filter / group options, in their declared order. */
export const SITE_STATUS_OPTIONS = SITE_STATUSES.map((value) => ({
  value,
  label: SITE_STATUS_PRESENTATION[value].label,
}));

/** A filled dot painted for `status`, labelled for assistive tech. */
export function SiteStatusMark({
  status,
}: {
  status: SiteStatus;
}): ReactElement {
  const { tone, label } = SITE_STATUS_PRESENTATION[status];
  return (
    <span role="img" aria-label={label} title={label}>
      <StatusDot tone={tone} />
    </span>
  );
}

/**
 * The status as a labelled pill — dot + words in the status's own tint — for a
 * row, card or header that names it. A deploy in flight pulses its dot.
 */
export function SiteStatusPill({
  status,
}: {
  status: SiteStatus;
}): ReactElement {
  const { tone, label } = SITE_STATUS_PRESENTATION[status];
  return (
    <Badge
      variant={STATUS_TONE_BADGE[tone]}
      shape="pill"
      icon={
        <StatusDot
          tone={tone}
          className={status === "deploying" ? "animate-pulse" : undefined}
        />
      }
    >
      {label}
    </Badge>
  );
}
