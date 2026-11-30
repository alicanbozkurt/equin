import type { BadgeVariant } from "@plugins/primitives/plugins/css/plugins/badge/core";
import type { EditedFileStatus } from "../../core";

/**
 * Chip paint per git status. A git status is a kind of change, not a status
 * tone, so its chips wear the accent (modified) and categorical hues — never
 * green / red / blue, which say how something went.
 */
const GIT_STATUS_BADGE: Record<EditedFileStatus, GitStatusBadgePaint> = {
  modified: { variant: "primary" },
  added: { variant: "categorical-7" },
  untracked: { variant: "categorical-7" },
  deleted: { variant: "categorical-10" },
  renamed: { variant: "categorical-5" },
  copied: { variant: "categorical-6" },
  clean: { variant: "muted" },
};

/** The `Badge` props that paint a git status's chip — spread onto `<Badge>`. */
export type GitStatusBadgePaint = { variant: BadgeVariant };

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
