import { formatRelativeTime } from "@plugins/primitives/plugins/relative-time/web";

/**
 * The one line of a row that tracks something shipped from `main` (a site
 * deployed from it, a release cut from it): how far behind `main` it is, then
 * when it last shipped — "142 commits behind main · deployed 11h ago",
 * "Up to date · released 2d ago". Every such row words it through this, so
 * two rows never say the same thing two ways. The dot already says the state
 * ("live", "fine"): the line never repeats it.
 */
export function behindMainSummary({
  behind,
  shipped,
}: {
  /** Commits on `main` it does not have. */
  behind: number;
  /** How it last shipped ("deployed", "released") and when; `null`: unknown. */
  shipped: { verb: string; at: Date } | null;
}): string {
  const lag =
    behind === 0
      ? "Up to date"
      : `${behind.toLocaleString("en-US")} ${behind === 1 ? "commit" : "commits"} behind main`;
  return shipped === null
    ? lag
    : `${lag} · ${shipped.verb} ${formatRelativeTime(shipped.at)}`;
}
