import { describe, expect, test } from "bun:test";
import type { AutoMergeSummary } from "./resources";
import { autoMergeReview } from "./review-state";

function merge(
  path: string,
  status: AutoMergeSummary["status"],
  acknowledgedAt?: string,
  scopeId?: string,
): AutoMergeSummary {
  return {
    path,
    ...(scopeId === undefined ? {} : { scopeId }),
    id: `${path}-${scopeId ?? "base"}`,
    mergedAt: "2026-11-30T00:00:00Z",
    status,
    notes: 0,
    removedFields: [],
    ...(acknowledgedAt === undefined ? {} : { acknowledgedAt }),
  };
}

describe("autoMergeReview", () => {
  test("a reviewed merge leaves the to-do and joins the history", () => {
    const review = autoMergeReview([
      merge("home.apps", "current", "2026-11-30T16:09:45.695Z"),
      merge("shell.sidebar", "current"),
      merge("tasks.list", "edited"),
    ]);
    expect([...review.unreviewed].sort()).toEqual([
      "shell.sidebar",
      "tasks.list",
    ]);
    expect([...review.reviewed]).toEqual(["home.apps"]);
  });

  test("a merge no longer in force is in neither", () => {
    const review = autoMergeReview([
      merge("a", "undone"),
      merge("b", "superseded"),
      merge("c", "superseded", "2026-11-30T00:00:00Z"),
    ]);
    expect(review.unreviewed.size).toBe(0);
    expect(review.reviewed.size).toBe(0);
  });

  test("a config stays a to-do while any of its scopes' merges is unreviewed", () => {
    const review = autoMergeReview([
      merge("theme", "current", "2026-11-30T00:00:00Z"),
      merge("theme", "current", undefined, "app:home"),
    ]);
    expect([...review.unreviewed]).toEqual(["theme"]);
    expect(review.reviewed.size).toBe(0);
  });
});
