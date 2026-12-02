import { expect, test } from "bun:test";
import { factOfGiven } from "./fact";

test("a given fact's times land on the days after the message's own day, in the zone", () => {
  // 23:30 in Paris on 1 Dec is 22:30 UTC: the message's day is Paris's.
  const message = new Date("2026-12-01T22:30:00Z");
  expect(
    factOfGiven(
      {
        kind: "booking",
        title: "Casa do Beco",
        startsAt: { days: 10, time: "13:00" },
        endsAt: { days: 14 },
        allDay: false,
        balanceDue: {
          amount: { amount: 392, currency: "EUR" },
          dueAt: { days: 10 },
        },
      },
      message,
      "Europe/Paris",
    ),
  ).toEqual({
    kind: "booking",
    title: "Casa do Beco",
    startsAt: "2026-12-11T12:00:00.000Z",
    endsAt: "2026-12-14T23:00:00.000Z",
    allDay: false,
    balanceDue: {
      amount: { amount: 392, currency: "EUR" },
      dueAt: "2026-12-10T23:00:00.000Z",
    },
  });
});

test("a fact without times is kept as given", () => {
  expect(
    factOfGiven(
      { kind: "receipt", amount: { amount: 10.9, currency: "EUR" } },
      new Date("2026-12-01T10:00:00Z"),
      "UTC",
    ),
  ).toEqual({ kind: "receipt", amount: { amount: 10.9, currency: "EUR" } });
});
