import { describe, expect, test } from "bun:test";
import type { JsonlEvent } from "@plugins/conversations/plugins/transcript-source/core";
import { usageFold, usageTotals } from "./usage";

function message(
  input: number,
  cacheRead: number,
  cacheCreation: number,
  output: number,
): JsonlEvent {
  return {
    kind: "assistant-text",
    at: "t",
    text: "",
    usage: { input, cacheRead, cacheCreation, output },
  };
}

const compaction: JsonlEvent = { kind: "compaction", at: "t", files: [] };

const fold = (events: JsonlEvent[]) =>
  usageTotals(events.reduce(usageFold.step, usageFold.init()));

describe("usageFold", () => {
  test("nothing before any message reported usage", () => {
    expect(fold([compaction])).toBeNull();
  });

  test("sums every message's prompt and output; context is the latest prompt", () => {
    expect(
      fold([message(10, 100, 20, 5), compaction, message(2, 50, 8, 7)]),
    ).toEqual({
      input: 12,
      cacheRead: 150,
      cacheCreation: 28,
      output: 12,
      total: 202,
      latestContext: 60,
      compactions: 1,
    });
  });

  test("counts each compaction", () => {
    expect(
      fold([message(1, 0, 0, 1), compaction, compaction])?.compactions,
    ).toBe(2);
  });
});
