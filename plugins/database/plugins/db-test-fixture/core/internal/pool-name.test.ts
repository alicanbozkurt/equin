import { describe, expect, test } from "bun:test";
import { MAIN_WORKTREE_NAME } from "@plugins/infra/plugins/namespace/core";
import {
  parseTestPoolDbName,
  parseTestPoolRecord,
  testPoolDbName,
} from "./pool-name";

describe("testPoolDbName / parseTestPoolDbName", () => {
  test("round-trips the index", () => {
    expect(testPoolDbName(7)).toBe("test_7__testpool");
    expect(parseTestPoolDbName(testPoolDbName(7))).toBe(7);
    expect(parseTestPoolDbName(testPoolDbName(0))).toBe(0);
  });

  test("declines names it did not mint", () => {
    expect(parseTestPoolDbName(MAIN_WORKTREE_NAME)).toBeNull();
    expect(parseTestPoolDbName("page_forest_test_1_abc__testdb")).toBeNull();
  });

  test("a suffixed name it cannot read throws", () => {
    expect(() => parseTestPoolDbName("x__testpool")).toThrow(/does not match/);
  });

  test("refuses a bad index", () => {
    expect(() => testPoolDbName(-1)).toThrow();
    expect(() => testPoolDbName(1.5)).toThrow();
  });
});

describe("parseTestPoolRecord", () => {
  test("no comment is no record; a foreign comment throws", () => {
    expect(parseTestPoolRecord(null)).toBeNull();
    expect(() => parseTestPoolRecord('{"v":2}')).toThrow();
  });
});
