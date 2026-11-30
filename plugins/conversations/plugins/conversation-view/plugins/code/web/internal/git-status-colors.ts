import {
  paintClass,
  type BadgeVariant,
  type PaintClass,
} from "@plugins/primitives/plugins/css/plugins/badge/core";
import type { EditedFileStatus } from "../../core";

/**
 * Chip paint per git status. A git status is a kind of change, not a status
 * tone, but its chips wear the badge variants' tinted look (added green,
 * deleted red, modified blue); rename and copy take categorical hues.
 */
const GIT_STATUS_BADGE: Record<EditedFileStatus, GitStatusBadgePaint> = {
  modified: { variant: "info" },
  added: { variant: "success" },
  untracked: { variant: "success" },
  deleted: { variant: "destructive" },
  renamed: {
    colorClass: paintClass("bg-categorical-5/15 text-categorical-5"),
  },
  copied: { colorClass: paintClass("bg-categorical-3/15 text-categorical-3") },
  clean: { variant: "muted" },
};

/** The `Badge` props that paint a git status's chip — spread onto `<Badge>`. */
export type GitStatusBadgePaint =
  | { variant: BadgeVariant; colorClass?: never }
  | { colorClass: PaintClass; variant?: never };

/**
 * Git-status → chip paint lookup. Statuses cross plugin boundaries as plain strings
 * (e.g. PluginChangedFile.status), so these accept any string and fall back to
 * `modified` for unknown values — keeping the narrowing + fallback in one place.
 */
export function gitStatusBadge(status: string): GitStatusBadgePaint {
  return (
    GIT_STATUS_BADGE[status as EditedFileStatus] ?? GIT_STATUS_BADGE.modified
  );
}
