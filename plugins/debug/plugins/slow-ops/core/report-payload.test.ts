import { describe, expect, test } from "bun:test";
import { slowOpWaitedOn, type SlowOpReportPayload } from "./report-payload";

const base: SlowOpReportPayload = {
  operationKind: "update",
  operation: "notifications",
  durationMs: 1287,
  ownMs: 1243,
  thresholdMs: 1000,
};

describe("slowOpWaitedOn", () => {
  test("a person's browser or a request: waited on", () => {
    expect(slowOpWaitedOn(base)).toBe(true);
  });
  test("background work: nobody waited", () => {
    expect(slowOpWaitedOn({ ...base, background: true })).toBe(false);
  });
  // report-1795647229-s16gto: an e2e run's update, ranked as a person's wait.
  test("an automated browser: nobody waited", () => {
    expect(slowOpWaitedOn({ ...base, automated: true })).toBe(false);
  });
});
