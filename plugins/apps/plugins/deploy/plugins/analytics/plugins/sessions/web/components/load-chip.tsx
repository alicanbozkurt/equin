import type { ReactNode } from "react";
import type { LoadTiming } from "@plugins/apps/plugins/deploy/plugins/analytics/plugins/collect/core";
import { Badge } from "@plugins/primitives/plugins/css/plugins/badge/web";
import {
  StatusDot,
  STATUS_TONE_TEXT,
} from "@plugins/primitives/plugins/css/plugins/status-dot/web";
import type { StatusTone } from "@plugins/primitives/plugins/css/plugins/badge/web";
import { ControlSizeProvider } from "@plugins/primitives/plugins/css/plugins/ui-kit/web";
import {
  loadSummary,
  loadTone,
  seconds,
  type LoadTone,
} from "../internal/load";

/** What each load verdict means, as a status tone (`status-dot`'s vocabulary). */
const TONE: Record<LoadTone, StatusTone> = {
  ok: "success",
  warn: "attention",
  bad: "failed",
};

/**
 * How long the visit's page load took, on its row: the ready time in its
 * tone, every measured phase on hover. A load that never got ready on screen
 * (a background tab) shows its server time alone, untoned; a prerender ready
 * when shown says so; no load recorded draws nothing — never "0 s".
 */
export function LoadChip({ load }: { load: LoadTiming | null }): ReactNode {
  if (load === null) return null;
  if (load.readyMs === null)
    return load.ttfbMs === null ? null : (
      <Badge shape="pill" tooltip={loadSummary(load)}>
        server {load.ttfbMs} ms
      </Badge>
    );
  const tone = TONE[loadTone(load.readyMs)];
  return (
    <Badge
      shape="pill"
      // A fast load stays a quiet chip; a slow one wears its tone in the words.
      className={tone === "success" ? undefined : STATUS_TONE_TEXT[tone]}
      tooltip={loadSummary(load)}
      icon={
        <ControlSizeProvider size="sm">
          <StatusDot tone={tone} />
        </ControlSizeProvider>
      }
    >
      {load.readyMs === 0 ? "prerendered" : seconds(load.readyMs, 1)}
    </Badge>
  );
}
