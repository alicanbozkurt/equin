import type { AutoMergeSummary } from "./resources";

/** The store paths of every merge in force, split by whether it was reviewed. */
export interface AutoMergeReview {
  /** A merge in force nobody reviewed yet: the review's to-do. */
  readonly unreviewed: ReadonlySet<string>;
  /** Every merge in force was reviewed (Looks good / Dismiss): the history. */
  readonly reviewed: ReadonlySet<string>;
}

/**
 * Splits the merges still in force (neither undone nor superseded) by review.
 * A config is a to-do while any of its merges in force (base or an app scope)
 * is unreviewed; it moves to the history once all are. The nav's fields and
 * the notice's count both read this, so they cannot disagree.
 */
export function autoMergeReview(
  merges: readonly AutoMergeSummary[],
): AutoMergeReview {
  const unreviewed = new Set<string>();
  const inForce = new Set<string>();
  for (const m of merges) {
    if (m.status !== "current" && m.status !== "edited") continue;
    inForce.add(m.path);
    if (m.acknowledgedAt === undefined) unreviewed.add(m.path);
  }
  const reviewed = new Set([...inForce].filter((p) => !unreviewed.has(p)));
  return { unreviewed, reviewed };
}
