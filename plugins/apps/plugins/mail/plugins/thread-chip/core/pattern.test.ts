import { expect, test } from "bun:test";
import { idChipPattern } from "@plugins/active-data/plugins/id-chip/core";
import { threadIdKind } from "@plugins/apps/plugins/mail/plugins/provider/core";

const chips = (text: string): string[] =>
  [...text.matchAll(new RegExp(idChipPattern(threadIdKind).source, "g"))].map(
    (m) => m[0],
  );

test("a thread id in prose is a chip — a Gmail one or a local uuid one", () => {
  expect(chips("see thread-1a22d5390372e40b.")).toEqual([
    "thread-1a22d5390372e40b",
  ]);
  expect(chips("thread-0b8f2e1c-6a1d-4c39-9e4f-1c2d3e4f5a6b")).toEqual([
    "thread-0b8f2e1c-6a1d-4c39-9e4f-1c2d3e4f5a6b",
  ]);
});

test("words that start with thread- are not", () => {
  expect(
    chips(
      "thread-pool, main-thread-stall, thread-cpu-clock, thread-deadbeef, /mail/thread/thread-1a22d5390372e40b/x",
    ),
  ).toEqual([]);
});
