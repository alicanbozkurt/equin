import { describe, expect, it } from "bun:test";
import { closedConversationRow } from "./conversation-close";
import type {
  ConversationStatus,
  ConversationWorkingOn,
} from "./conversation-status";

const at = new Date("2026-11-30T10:00:00Z");
const since = new Date("2026-11-30T09:00:00Z");

describe("closedConversationRow", () => {
  it("writes the close's columns, restarts statusSince and clears active", () => {
    const row: {
      id: string;
      status: ConversationStatus;
      statusSince: Date | null;
      endedAt: Date | null;
      workingOn: ConversationWorkingOn | null;
      statusUnverifiedSince: Date | null;
      active: boolean;
      title: string;
    } = {
      id: "c1",
      status: "working",
      statusSince: since,
      endedAt: null,
      workingOn: "turn",
      statusUnverifiedSince: since,
      active: true,
      title: "t",
    };
    expect(closedConversationRow(row, at)).toEqual({
      id: "c1",
      status: "done",
      statusSince: at,
      endedAt: at,
      workingOn: null,
      statusUnverifiedSince: null,
      active: false,
      title: "t",
    });
  });

  it("keeps statusSince on a row already done, and adds no active it did not carry", () => {
    const out = closedConversationRow(
      { status: "done" as const, statusSince: since },
      at,
    );
    expect(out.statusSince).toBe(since);
    expect("active" in out).toBe(false);
  });
});
