/** One entry of "Recent": a question asked, or a Google place opened from a search. */
export type RecentEntry<Run, Opened> =
  | { kind: "question"; at: Date; run: Run }
  | { kind: "opened"; at: Date; entry: Opened };

/** The questions and the opened places merged by time, newest first, the first `shown`. */
export function recentOf<
  Run extends { createdAt: Date },
  Opened extends { openedAt: Date },
>(
  runs: readonly Run[],
  opened: readonly Opened[],
  shown: number,
): RecentEntry<Run, Opened>[] {
  return [
    ...runs.map((run): RecentEntry<Run, Opened> => ({
      kind: "question",
      at: run.createdAt,
      run,
    })),
    ...opened.map((entry): RecentEntry<Run, Opened> => ({
      kind: "opened",
      at: entry.openedAt,
      entry,
    })),
  ]
    .sort((a, b) => b.at.getTime() - a.at.getTime())
    .slice(0, shown);
}
