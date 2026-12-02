import { describe, expect, test } from "bun:test";
import { MAIN_WORKTREE_NAME } from "@plugins/infra/plugins/namespace/core";
import {
  leaseOrder,
  parseTestPoolDbName,
  parseTestPoolRecord,
  testPoolDbName,
  TEST_POOL_FOREIGN_TAKEOVER_IDLE_MS,
  type TestPoolCandidate,
  type TestPoolRecord,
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

describe("leaseOrder", () => {
  const NOW = 10 * TEST_POOL_FOREIGN_TAKEOVER_IDLE_MS;
  const rec = (key: string | null, idleMs: number): TestPoolRecord => ({
    v: 1,
    key,
    fingerprint: key === null ? "" : "fp",
    sequences: {},
    leasedAt: NOW - idleMs,
    leasedBy: "x",
  });
  const m = (
    index: number,
    record: TestPoolRecord | null,
  ): TestPoolCandidate => ({
    name: testPoolDbName(index),
    index,
    record,
  });
  const order = (members: TestPoolCandidate[], key: string | null) =>
    leaseOrder(members, key, NOW).map((c) => c.index);

  test("same baseline first, then empty members, then stale foreign ones", () => {
    const members = [
      m(0, rec("other", TEST_POOL_FOREIGN_TAKEOVER_IDLE_MS)),
      m(1, null),
      m(2, rec("mig", 0)),
      m(3, rec(null, 0)),
      m(4, rec("mig", 5)),
    ];
    expect(order(members, "mig")).toEqual([2, 4, 1, 3, 0]);
  });

  test("a member of another baseline leased within the hour is never offered", () => {
    // The 2026-12-02 thrash: a no-baseline suite wiped a migrated member, and
    // the next migrated suite replayed every migration into it.
    const members = [m(0, rec("mig", TEST_POOL_FOREIGN_TAKEOVER_IDLE_MS - 1))];
    expect(order(members, null)).toEqual([]);
    expect(order(members, "other")).toEqual([]);
    expect(order(members, "mig")).toEqual([0]);
  });

  test("no baseline: members holding nothing rank with its own", () => {
    const members = [m(0, rec("mig", 0)), m(1, rec(null, 0)), m(2, null)];
    expect(order(members, null)).toEqual([1, 2]);
  });
});
