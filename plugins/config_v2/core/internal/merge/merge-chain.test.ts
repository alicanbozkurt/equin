import { describe, expect, test } from "bun:test";
import {
  chainDecisions,
  chainMergeRecord,
  continuesMergeChain,
} from "./merge-chain";
import { buildMergeRecord, recordMerges } from "./merge-record";
import type { FieldDecision } from "./deep-merge";
import type { JsonValue } from "../types";

function merge(
  id: string,
  from: string,
  to: string,
  sides: { base: JsonValue; yours: JsonValue; theirs: JsonValue },
  result: Record<string, JsonValue>,
  decisions: FieldDecision[] = [],
) {
  return buildMergeRecord({
    id,
    now: new Date(`2026-11-2${id.length}T00:00:00Z`),
    fromHash: from,
    toHash: to,
    ...sides,
    result,
    decisions,
    placements: [],
    undo: {
      override: { content: sides.yours, hash: from },
      ancestor: { content: sides.base, hash: from },
    },
  });
}

const first = merge(
  "a",
  "h0",
  "h1",
  {
    base: { prompt: "p0", mode: "x" },
    yours: { prompt: "mine", mode: "y" },
    theirs: { prompt: "p1", mode: "x" },
  },
  { prompt: "mine", mode: "y" },
  [
    {
      kind: "yours-won",
      path: ["prompt"],
      base: "p0",
      yours: "mine",
      theirs: "p1",
    },
  ],
);

describe("continuesMergeChain", () => {
  test("a record nobody validated, the override still on its origin", () => {
    expect(continuesMergeChain(first, "h1")).toBe(true);
    // A conflict resolved by hand re-anchored the override.
    expect(continuesMergeChain(first, "h2")).toBe(false);
    expect(
      continuesMergeChain({ ...first, acknowledgedAt: "2026-11-26" }, "h1"),
    ).toBe(false);
    expect(
      continuesMergeChain({ ...first, undoneAt: "2026-11-26" }, "h1"),
    ).toBe(false);
  });
});

describe("chainMergeRecord", () => {
  const second = merge(
    "bb",
    "h1",
    "h2",
    {
      base: { prompt: "p1", mode: "x" },
      yours: { prompt: "mine", mode: "y" },
      theirs: { prompt: "p2", mode: "x", extra: 1 },
    },
    { prompt: "mine", mode: "y", extra: 1 },
    [
      {
        kind: "yours-won",
        path: ["prompt"],
        base: "p1",
        yours: "mine",
        theirs: "p2",
      },
    ],
  );

  test("keeps the validated state and Undo's target; moves the rest to the latest", () => {
    const chained = chainMergeRecord(first, second, []);
    expect(chained.id).toBe("bb");
    expect(chained.fromHash).toBe("h0");
    expect(chained.toHash).toBe("h2");
    expect(chained.inputs).toEqual({
      base: first.inputs.base,
      yours: first.inputs.yours,
      theirs: second.inputs.theirs,
    });
    expect(chained.result).toEqual(second.result);
    expect(chained.undo).toEqual(first.undo);
    expect(recordMerges(chained).map((m) => m.id)).toEqual(["a", "bb"]);
    // One decision per path: the validated base and yours, the newest theirs.
    expect(chained.decisions).toEqual([
      {
        kind: "yours-won",
        path: ["prompt"],
        base: "p0",
        yours: "mine",
        theirs: "p2",
      },
    ]);
  });

  test("a third merge chains on, and a fresh merge is the only one that may", () => {
    const third = merge(
      "ccc",
      "h2",
      "h3",
      { base: {}, yours: {}, theirs: {} },
      { prompt: "mine", mode: "y", extra: 1 },
    );
    const chained = chainMergeRecord(
      chainMergeRecord(first, second, []),
      third,
      ["mode"],
    );
    expect(recordMerges(chained).map((m) => [m.id, m.editedFields])).toEqual([
      ["a", []],
      ["bb", []],
      ["ccc", ["mode"]],
    ]);
    expect(chained.undo).toEqual(first.undo);
    expect(() => chainMergeRecord(first, chained, [])).toThrow(
      "only a fresh merge chains",
    );
  });

  test("a record written before chains reads as one merge", () => {
    const { merges: _, ...legacy } = first;
    expect(recordMerges(legacy).map((m) => m.id)).toEqual(["a"]);
    expect(
      recordMerges(chainMergeRecord(legacy, second, [])).map((m) => m.id),
    ).toEqual(["a", "bb"]);
  });
});

describe("chainDecisions", () => {
  test("a later removal replaces what an earlier merge kept, with your validated value", () => {
    expect(
      chainDecisions(
        first,
        [
          {
            kind: "removed-dropped",
            path: ["prompt"],
            yours: "edited",
            reason: "gone",
          },
        ],
        {},
      ),
    ).toEqual([
      {
        kind: "removed-dropped",
        path: ["prompt"],
        yours: "mine",
        reason: "gone",
      },
    ]);
  });

  test("a path only the latest merge decided reads base and yours from the validated state", () => {
    expect(
      chainDecisions(
        first,
        [
          {
            kind: "yours-won",
            path: ["mode"],
            base: "x",
            yours: "y",
            theirs: "z",
          },
        ],
        { prompt: "p1", mode: "z" },
      ),
    ).toEqual([
      first.decisions[0]!,
      { kind: "yours-won", path: ["mode"], base: "x", yours: "y", theirs: "z" },
    ]);
  });

  test("a removal drops the earlier decisions under it; a rename moves them", () => {
    const deep = {
      ...first,
      decisions: [
        {
          kind: "yours-won" as const,
          path: ["limits", "max"],
          base: 1,
          yours: 2,
          theirs: 3,
        },
      ],
    };
    expect(
      chainDecisions(
        deep,
        [{ kind: "removed-dropped", path: ["limits"], yours: { max: 2 } }],
        {},
      ),
    ).toEqual([
      { kind: "removed-dropped", path: ["limits"], yours: { max: 2 } },
    ]);
    expect(
      chainDecisions(
        deep,
        [
          {
            kind: "removed-renamed",
            path: ["limits"],
            to: ["bounds"],
            yours: { max: 2 },
          },
        ],
        { bounds: { max: 4 } },
      ),
    ).toEqual([
      {
        kind: "yours-won",
        path: ["bounds", "max"],
        base: 1,
        yours: 2,
        theirs: 4,
      },
      {
        kind: "removed-renamed",
        path: ["limits"],
        to: ["bounds"],
        yours: { max: 2 },
      },
    ]);
  });

  test("an earlier decision takes the newest default, and ends once it is yours", () => {
    expect(chainDecisions(first, [], { prompt: "p2" })).toEqual([
      {
        kind: "yours-won",
        path: ["prompt"],
        base: "p0",
        yours: "mine",
        theirs: "p2",
      },
    ]);
    // Update 2 adopted the user's prompt: nothing both sides changed is left.
    expect(chainDecisions(first, [], { prompt: "mine" })).toEqual([]);
  });
});
