import { describe, it, expect, afterEach } from "vitest";
import { cleanup, renderHook } from "@testing-library/react";
import {
  draftInsert,
  draftSeed,
  type TaskDraftInsert,
} from "../insert-request";
import { useApplyInsert } from "../use-apply-insert";

afterEach(cleanup);

function harness(empty: boolean) {
  const applied: string[] = [];
  const apply = (s: string) => applied.push(s);
  const hook = renderHook(
    ({
      insert,
      empty,
    }: {
      insert: TaskDraftInsert | undefined;
      empty: boolean;
    }) => useApplyInsert(insert, empty, apply),
    {
      initialProps: { insert: undefined as TaskDraftInsert | undefined, empty },
    },
  );
  return { applied, hook };
}

describe("useApplyInsert", () => {
  it("applies each request once, the same text twice when asked twice", () => {
    const { applied, hook } = harness(false);
    const first = draftInsert("x");
    hook.rerender({ insert: first, empty: false });
    hook.rerender({ insert: first, empty: false });
    expect(applied).toEqual(["x"]);
    hook.rerender({ insert: draftInsert("x"), empty: false });
    expect(applied).toEqual(["x", "x"]);
  });

  it("seeds only an empty draft", () => {
    const { applied, hook } = harness(false);
    hook.rerender({ insert: draftSeed("seed"), empty: false });
    expect(applied).toEqual([]);
    hook.rerender({ insert: draftSeed("seed"), empty: true });
    expect(applied).toEqual(["seed"]);
  });
});

describe("useApplyInsert onTaken", () => {
  it("is told every request taken, a skipped seed too", () => {
    const taken: number[] = [];
    const seed = draftSeed("s");
    const add = draftInsert("a");
    const hook = renderHook(
      ({ insert }: { insert: TaskDraftInsert }) =>
        useApplyInsert(
          insert,
          false,
          () => {},
          (id) => taken.push(id),
        ),
      { initialProps: { insert: seed } },
    );
    hook.rerender({ insert: add });
    hook.rerender({ insert: add });
    expect(taken).toEqual([seed.id, add.id]);
  });
});
