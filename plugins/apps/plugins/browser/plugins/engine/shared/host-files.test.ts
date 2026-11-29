import { describe, expect, test } from "bun:test";
import { EngineHostStatusSchema } from "./host-files";

const identity = {
  protocol: 2,
  codeId: "a858c75d65ac7378",
  pid: 98992,
  launchedBy: "att-1795992102-tz0g0d",
  startedAt: "2026-11-29T22:15:56.261Z",
  state: "ready",
  exitReason: null,
  updatedAt: "2026-11-29T22:32:20.968Z",
};

describe("EngineHostStatusSchema", () => {
  // report-1795992221-e9g1kd: a host from before `holders` must still read as
  // a host (so main replaces it), not as an unreadable file.
  test("an older host's status, without counts added since, is readable", () => {
    const older = { ...identity, pages: 11, sockets: 0, idleExitAt: null };
    expect(EngineHostStatusSchema.parse(older)).toEqual(identity as never);
  });

  test("a status with counts the reader does not know is readable", () => {
    const newer = { ...identity, holders: 1, someLaterCount: 3 };
    expect(EngineHostStatusSchema.parse(newer).codeId).toBe(identity.codeId);
  });

  test("a status missing its identity is refused", () => {
    const { codeId: _codeId, ...noCode } = identity;
    expect(EngineHostStatusSchema.safeParse(noCode).success).toBe(false);
  });
});
