import { describe, expect, test } from "bun:test";
import { splitHeadline } from "./headline";

describe("splitHeadline", () => {
  test("a one-sentence subject is all headline", () => {
    expect(splitHeadline("add the thing")).toEqual({
      headline: "add the thing",
      rest: "",
    });
    expect(splitHeadline("add the thing.")).toEqual({
      headline: "add the thing.",
      rest: "",
    });
  });

  test("cuts at the first sentence end", () => {
    expect(
      splitHeadline(
        "only main gets tokens. Filed from task-1: x. Cause: every checkout.",
      ),
    ).toEqual({
      headline: "only main gets tokens.",
      rest: "Filed from task-1: x. Cause: every checkout.",
    });
  });

  test("paths, files and versions do not end a sentence", () => {
    expect(
      splitHeadline("run ./equin deploy on x.test.ts at v1.2 now. Then go"),
    ).toEqual({
      headline: "run ./equin deploy on x.test.ts at v1.2 now.",
      rest: "Then go",
    });
  });

  test("a lowercase continuation is not a new sentence", () => {
    expect(splitHeadline("a. b and c").rest).toBe("");
  });

  test("skips abbreviations", () => {
    expect(splitHeadline("drop a scope (e.g. Gmail) here. Next")).toEqual({
      headline: "drop a scope (e.g. Gmail) here.",
      rest: "Next",
    });
  });
});
