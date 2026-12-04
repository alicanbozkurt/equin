import { describe, expect, test } from "bun:test";
import { recentOf } from "./recent";

const at = (iso: string) => new Date(iso);

describe("recentOf", () => {
  test("merges questions and opened places newest first, cut at shown", () => {
    const runs = [
      { id: "q2", createdAt: at("2026-12-04T10:00:00Z") },
      { id: "q1", createdAt: at("2026-12-01T10:00:00Z") },
    ];
    const opened = [
      { id: "p2", openedAt: at("2026-12-04T12:00:00Z") },
      { id: "p1", openedAt: at("2026-12-02T10:00:00Z") },
    ];
    const ids = recentOf(runs, opened, 3).map((e) =>
      e.kind === "question" ? e.run.id : e.entry.id,
    );
    expect(ids).toEqual(["p2", "q2", "p1"]);
  });

  test("nothing in, nothing out", () => {
    expect(recentOf([], [], 5)).toEqual([]);
  });
});
