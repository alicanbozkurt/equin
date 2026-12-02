import { describe, expect, test } from "bun:test";
import {
  createDateFormatter,
  DEFAULT_DATE_FORMAT_PREFS,
} from "@plugins/fields/plugins/date/plugins/format/core/testing";
import type { MailFact } from "@plugins/apps/plugins/mail/plugins/sorting/core";
import { codeValid, rowFactMarks, timeLeft } from "./row-fact";

const fmt = createDateFormatter({ ...DEFAULT_DATE_FORMAT_PREFS, clock: "h23" });
const NOW = new Date(2026, 11, 1, 12, 0);
const at = (d: number, h = 0, m = 0) =>
  new Date(2026, 11, d, h, m).toISOString();
const texts = (f: MailFact) =>
  rowFactMarks(f, NOW, fmt).map((m) =>
    m.kind === "text"
      ? m.text
      : m.kind === "steps"
        ? `steps:${m.label}`
        : `copy:${m.code}`,
  );

describe("rowFactMarks", () => {
  test("a code that still works: the code, its time left and Copy", () => {
    const code: MailFact = {
      kind: "code",
      code: "482913",
      expiresAt: at(1, 12, 8),
    };
    expect(texts(code)).toEqual(["482913", "8 min left", "copy:482913"]);
  });

  test("a code with no expiry stays copyable, an expired one says nothing", () => {
    // Whether the thread needs the user is the model's guess: a code it
    // marked as not needing them is still there to copy.
    expect(texts({ kind: "code", code: "675334" })).toEqual([
      "675334",
      "copy:675334",
    ]);
    const expired: MailFact = {
      kind: "code",
      code: "1",
      expiresAt: at(1, 11, 0),
    };
    expect(texts(expired)).toEqual([]);
    expect(codeValid({ kind: "code", code: "1" }, NOW)).toBe(true);
  });

  test("a bill: the amount and its due day, nothing under direct debit; overdue says so", () => {
    const bill: MailFact = {
      kind: "bill",
      title: "Electricity",
      amount: { amount: 84.2, currency: "EUR" },
      dueAt: at(5),
      autopay: false,
    };
    const [amount, due] = texts(bill);
    expect(amount).toContain("84.20");
    expect(due).toStartWith("Due ");
    expect(texts({ ...bill, autopay: true })).toEqual([]);
    expect(texts({ ...bill, dueAt: at(1) })[1]).toStartWith("Due ");
    expect(
      texts({ ...bill, dueAt: new Date(2026, 10, 28).toISOString() })[1],
    ).toStartWith("Overdue since ");
  });

  test("an invitation: its day and time; a whole day without a time", () => {
    const ev: MailFact = {
      kind: "event",
      title: "Salsa",
      startsAt: at(5, 19, 30),
      allDay: false,
    };
    expect(texts(ev)[0]).toContain("19:30");
    expect(texts({ ...ev, allDay: true })[0]).not.toContain("19:30");
  });

  test("a booking adds its balance due", () => {
    const b: MailFact = {
      kind: "booking",
      title: "Chalet",
      startsAt: at(14),
      endsAt: at(17),
      allDay: true,
      balanceDue: { amount: { amount: 120, currency: "EUR" }, dueAt: at(3) },
    };
    const [when, balance] = texts(b);
    expect(when).toContain("–");
    expect(balance).toContain("due");
  });

  test("a delivery: its steps, delivered or its ETA", () => {
    expect(texts({ kind: "delivery", item: "Shoes", step: 4 })).toEqual([
      "steps:Delivered",
    ]);
    expect(
      texts({ kind: "delivery", item: "Shoes", step: 2, eta: at(3) })[0],
    ).toStartWith("steps:Arrives ");
    expect(texts({ kind: "delivery", item: "Shoes", step: 1 })).toEqual([
      "steps:Ordered",
    ]);
  });

  test("a pull request only while it waits on the user; an issue never; offers and alerts say nothing", () => {
    const pr: MailFact = {
      kind: "pr",
      repo: "a/b",
      number: 1,
      title: "x",
      isIssue: false,
      state: "changes",
      waitingOnYou: true,
    };
    expect(texts(pr)).toEqual(["Changes requested"]);
    expect(texts({ ...pr, state: "open" })).toEqual(["Waiting on you"]);
    expect(texts({ ...pr, waitingOnYou: false })).toEqual([]);
    expect(texts({ ...pr, isIssue: true })).toEqual([]);
    expect(texts({ kind: "offer", title: "Gig", price: "€20" })).toEqual([]);
    expect(texts({ kind: "alert", title: "New sign-in", text: "x" })).toEqual(
      [],
    );
  });
});

describe("timeLeft", () => {
  test("minutes, then hours, then the day", () => {
    expect(timeLeft(new Date(NOW.getTime() + 30_000), NOW, fmt)).toBe(
      "1 min left",
    );
    expect(timeLeft(new Date(NOW.getTime() + 3 * 3_600_000), NOW, fmt)).toBe(
      "3 h left",
    );
    expect(timeLeft(new Date(2026, 11, 9), NOW, fmt)).toStartWith("until ");
  });
});
