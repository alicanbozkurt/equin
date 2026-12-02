import { describe, expect, test } from "bun:test";
import type { MailSortingStatus } from "../../core";
import { sortingHealth } from "./status-view";

const NOW = Date.parse("2026-12-01T12:00:00Z");
const on = (
  over: Partial<Extract<MailSortingStatus, { kind: "on" }>>,
): Parameters<typeof sortingHealth>[0] =>
  ({
    status: "ready",
    data: {
      kind: "on",
      waiting: 0,
      oldestQueuedAt: null,
      failed: 0,
      lastError: null,
      sortedToday: 0,
      claudeBlocked: null,
      readWait: null,
      ...over,
    },
  }) as Parameters<typeof sortingHealth>[0];

describe("the Mail sorting row", () => {
  test("absent while sorting is off", () => {
    expect(
      sortingHealth(
        { status: "ready", data: { kind: "off" } } as Parameters<
          typeof sortingHealth
        >[0],
        NOW,
      ).state,
    ).toBe("absent");
  });
  test("ok when nothing waits; in progress while mail waits", () => {
    expect(sortingHealth(on({ sortedToday: 3 }), NOW)).toEqual({
      state: "ok",
      summary: "Up to date — 3 messages sorted by the model today",
    });
    expect(
      sortingHealth(
        on({ waiting: 2, oldestQueuedAt: "2026-12-01T11:58:00.000Z" }),
        NOW,
      ).state,
    ).toBe("info");
  });
  test("attention past 5 minutes, while Claude Code cannot run, or for failures", () => {
    expect(
      sortingHealth(
        on({ waiting: 1, oldestQueuedAt: "2026-12-01T11:50:00.000Z" }),
        NOW,
      ).state,
    ).toBe("attention");
    const blocked = sortingHealth(
      on({ waiting: 1, claudeBlocked: "Claude Code is signed out" }),
      NOW,
    );
    expect(blocked.state).toBe("attention");
    expect(blocked.summary).toContain("Claude Code is signed out");
    expect(sortingHealth(on({ failed: 1, lastError: "x" }), NOW).state).toBe(
      "attention",
    );
  });
  test("a wait on the mail provider says why mail waits", () => {
    const slow = sortingHealth(
      on({
        waiting: 903,
        oldestQueuedAt: "2026-12-01T11:30:00.000Z",
        readWait: "Waiting on Gmail's per-minute quota",
      }),
      NOW,
    );
    expect(slow.state).toBe("attention");
    expect(slow.summary).toBe(
      "903 messages waiting, the oldest for 30 min (waiting on Gmail's per-minute quota to read their mail)",
    );
    expect(
      sortingHealth(
        on({
          waiting: 2,
          oldestQueuedAt: "2026-12-01T11:59:00.000Z",
          readWait: "Waiting on Gmail's per-minute quota",
        }),
        NOW,
      ).summary,
    ).toBe(
      "Sorting 2 messages… (waiting on Gmail's per-minute quota to read their mail)",
    );
  });
});
