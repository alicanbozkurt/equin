import { describe, expect, test } from "bun:test";
import type { MailFact } from "../../core";
import { upcomingRows, type UpcomingSource } from "./upcoming";

const NOW = new Date("2026-12-01T12:00:00.000Z");

function source(
  messageId: string,
  fact: MailFact,
  mailboxes: string[] | null = ["role:inbox"],
): UpcomingSource {
  return {
    messageId,
    threadId: `t-${messageId}`,
    fact,
    thread:
      mailboxes === null
        ? null
        : {
            subject: "Subject",
            messages: [
              {
                id: messageId,
                date: "2026-11-30T08:00:00.000Z",
                mailboxes,
                unread: true,
                from: { name: "Salsa Club", address: "hi@salsa.example" },
              },
            ],
          },
  };
}

const event = (startsAt: string): MailFact => ({
  kind: "event",
  title: "Salsa class",
  startsAt,
  allDay: false,
  place: "Studio 4",
});

describe("upcomingRows", () => {
  test("dated kinds only, soonest first; offers and undated facts left out", () => {
    const rows = upcomingRows(
      [
        source("b", event("2026-12-05T18:30:00.000Z")),
        source("a", {
          kind: "bill",
          title: "Electricity",
          amount: { amount: 84.2, currency: "EUR" },
          dueAt: "2026-12-03T00:00:00.000Z",
          autopay: false,
        }),
        source("offer", {
          kind: "offer",
          title: "Concert",
          startsAt: "2026-12-04T19:00:00.000Z",
        }),
        source("bill-undated", {
          kind: "bill",
          title: "Water",
          amount: { amount: 20, currency: "EUR" },
          autopay: false,
        }),
        source("code", {
          kind: "code",
          code: "123456",
          expiresAt: "2026-12-01T12:10:00.000Z",
        }),
      ],
      NOW,
    );
    expect(rows.map((r) => r.id)).toEqual(["a", "b"]);
    expect(rows[1]).toMatchObject({
      title: "Salsa class",
      kind: "event",
      place: "Studio 4",
      from: "Salsa Club",
      done: false,
      allDay: false,
      unread: true,
      threadId: "t-b",
    });
    expect(rows[0]!.allDay).toBe(true);
  });

  test("a day of the past is kept, older dates dropped", () => {
    const rows = upcomingRows(
      [
        source("yesterday", event("2026-11-30T20:00:00.000Z")),
        source("last-week", event("2026-11-24T20:00:00.000Z")),
      ],
      NOW,
    );
    expect(rows.map((r) => r.id)).toEqual(["yesterday"]);
  });

  test("Done when out of the Inbox; spam, trash and a deleted message left out", () => {
    const at = "2026-12-05T18:30:00.000Z";
    const deleted = source("gone", event(at));
    deleted.thread = { subject: "s", messages: [] };
    const rows = upcomingRows(
      [
        source("done", event(at), []),
        source("trash", event(at), ["role:trash"]),
        source("spam", event(at), ["role:spam"]),
        deleted,
        source("evicted", event(at), null),
      ],
      NOW,
    );
    expect(rows.map((r) => [r.id, r.done, r.from, r.receivedAt])).toEqual([
      ["done", true, "Salsa Club", new Date("2026-11-30T08:00:00.000Z")],
      ["evicted", null, null, null],
    ]);
  });
});
