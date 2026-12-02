import { describe, expect, test } from "bun:test";
import { draftMenuFilter } from "./block-menu-filter";

describe("draftMenuFilter", () => {
  test("a leading / typed into a + draft is the trigger, not filter text", () => {
    expect(draftMenuFilter("/p")).toBe("p");
    expect(draftMenuFilter("/")).toBe("");
  });
  test("plain draft text filters as typed", () => {
    expect(draftMenuFilter("head")).toBe("head");
    expect(draftMenuFilter("")).toBe("");
  });
  test("only one leading / is the trigger", () => {
    expect(draftMenuFilter("//")).toBe("/");
    expect(draftMenuFilter("a/b")).toBe("a/b");
  });
});
