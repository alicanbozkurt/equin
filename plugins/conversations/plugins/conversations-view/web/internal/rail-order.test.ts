import { describe, expect, test } from "bun:test";
import { railConversations } from "./rail-order";

import type { ConversationStatus } from "@plugins/tasks/plugins/tasks-core/core";

const at = (ms: number) => new Date(ms);
const row = (id: string, status: ConversationStatus, created: number) => ({
  id,
  status,
  statusUnverifiedSince: null as Date | null,
  createdAt: at(created),
});

describe("railConversations", () => {
  test("keeps the live ones, working first, then starting, then waiting, newest first within", () => {
    const rows = [
      row("w-old", "working", 1),
      row("gone", "gone", 9),
      row("s", "starting", 8),
      row("q", "waiting", 2),
      row("w-new", "working", 5),
      row("done", "done", 7),
    ];
    expect(railConversations(rows).map((r) => r.id)).toEqual([
      "w-new",
      "w-old",
      "s",
      "q",
    ]);
  });

  test("an unverified row ranks last, whatever its last known status", () => {
    const rows = [
      { ...row("w-unknown", "working", 9), statusUnverifiedSince: at(1) },
      row("q", "waiting", 2),
    ];
    expect(railConversations(rows).map((r) => r.id)).toEqual([
      "q",
      "w-unknown",
    ]);
  });
});
