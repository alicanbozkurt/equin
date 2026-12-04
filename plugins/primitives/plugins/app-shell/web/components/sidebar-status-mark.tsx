import type { ReactElement } from "react";
import { Avatar } from "@plugins/primitives/plugins/avatar/web";
import type { StatusTone } from "@plugins/primitives/plugins/css/plugins/badge/web";
import {
  StatusDot,
  statusDotPaintClass,
} from "@plugins/primitives/plugins/css/plugins/status-dot/web";
import { ControlSizeProvider } from "@plugins/primitives/plugins/css/plugins/ui-kit/web";

/**
 * The lead of a sidebar row for a record with a status (a site, a server):
 * its status dot in the full sidebar; in the icon rail (`rail:`), where the
 * row is its lead alone, a dot would not say WHICH record it is, so the lead
 * becomes the record's monogram — a neutral disc with the name's first letter
 * — wearing the status dot at its corner. One element, both forms mounted, so
 * the peek swaps them without a remount; one accessible image named by the
 * status (the row's label names the record).
 */
export function SidebarStatusMark({
  name,
  tone,
  label,
}: {
  /** The record's name, whose first letter is its monogram in the rail. */
  name: string;
  tone: StatusTone;
  /** The status in words. */
  label: string;
}): ReactElement {
  return (
    <span role="img" aria-label={label} title={label}>
      <StatusDot tone={tone} className="rail:hidden" />
      {/* The rail's glyph box is the 16px avatar tier. Neutral: the colour
          on the disc is the status, never a hashed hue beside it. */}
      <span className="hidden rail:contents">
        <ControlSizeProvider size="xs">
          <Avatar
            colorless
            fallbackGlyph={name}
            statusDot={statusDotPaintClass({ tone })}
          />
        </ControlSizeProvider>
      </span>
    </span>
  );
}
