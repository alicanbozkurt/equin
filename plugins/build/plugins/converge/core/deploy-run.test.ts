import { describe, expect, test } from "bun:test";
import {
  DeployRunRecordSchema,
  mainDeployState,
  type DeployRunEnd,
  type DeployRunRecord,
  type MainDeployReadings,
} from "./deploy-run";

const SHA = "a".repeat(40);
const OLD = "b".repeat(40);

function record(ended: DeployRunEnd | null, head = SHA): DeployRunRecord {
  return DeployRunRecordSchema.parse({
    v: 1,
    pid: 42,
    startedAt: "2026-11-30T10:00:00.000Z",
    head,
    ended,
  });
}

function end(over: Partial<DeployRunEnd> = {}): DeployRunEnd {
  return {
    at: "2026-11-30T10:05:00.000Z",
    exitCode: 0,
    error: null,
    builds: { kind: "settled", main: "converged", line: "converged at aaa" },
    gateway: { kind: "current", line: "current" },
    ...over,
  };
}

function readings(over: Partial<MainDeployReadings>): MainDeployReadings {
  return {
    landed: true,
    record: { kind: "present", record: record(end()) },
    lockHeld: false,
    headHolds: true,
    served: { commit: SHA, holds: true },
    ...over,
  };
}

describe("mainDeployState", () => {
  test("not on main yet", () => {
    expect(mainDeployState(readings({ landed: false })).kind).toBe(
      "not-landed",
    );
  });

  test("a run holding the lock is running, whatever the record says", () => {
    expect(mainDeployState(readings({ lockHeld: true })).kind).toBe("running");
  });

  test("served and the covering run ended cleanly: ok", () => {
    expect(mainDeployState(readings({}))).toMatchObject({
      kind: "ok",
      served: SHA,
    });
  });

  test("the last run converged toward an older commit: waiting for the next", () => {
    const s = mainDeployState(
      readings({
        record: { kind: "present", record: record(end(), OLD) },
        headHolds: false,
        served: { commit: OLD, holds: false },
      }),
    );
    expect(s.kind).toBe("waiting");
  });

  test("a record with no end and a free lock is a run that died", () => {
    expect(
      mainDeployState(
        readings({ record: { kind: "present", record: record(null) } }),
      ),
    ).toMatchObject({
      kind: "failed",
      step: "converge",
      report: "main-deploy-failed",
    });
  });

  test("a non-zero run is a converge failure even when main serves the commit", () => {
    expect(
      mainDeployState(
        readings({
          record: {
            kind: "present",
            record: record(end({ exitCode: 1, error: "boom" })),
          },
        }),
      ),
    ).toMatchObject({ kind: "failed", step: "converge" });
  });

  test("a failed gateway follow is the gateway step's failure", () => {
    expect(
      mainDeployState(
        readings({
          record: {
            kind: "present",
            record: record(
              end({ gateway: { kind: "failed", line: "rolled back" } }),
            ),
          },
        }),
      ),
    ).toMatchObject({
      kind: "failed",
      step: "gateway",
      report: "gateway-restart-failed",
    });
  });

  test("a failed build that left the old commit served", () => {
    expect(
      mainDeployState(
        readings({
          record: {
            kind: "present",
            record: record(
              end({
                builds: {
                  kind: "settled",
                  main: "failed",
                  line: "deploy of aaa failed",
                },
              }),
            ),
          },
          served: { commit: OLD, holds: false },
        }),
      ),
    ).toMatchObject({ kind: "failed", step: "build", report: "build-failed" });
  });

  test("auto-build off is blocked, not failed", () => {
    expect(
      mainDeployState(
        readings({
          record: {
            kind: "present",
            record: record(
              end({
                builds: {
                  kind: "settled",
                  main: "auto-build-off",
                  line: "auto-build is off",
                },
              }),
            ),
          },
          served: { commit: OLD, holds: false },
        }),
      ).kind,
    ).toBe("blocked");
  });

  test("an unsettled run leaves it to the next run", () => {
    expect(
      mainDeployState(
        readings({
          record: {
            kind: "present",
            record: record(
              end({
                builds: { kind: "unsettled", line: "a live build holds it" },
              }),
            ),
          },
          served: { commit: OLD, holds: false },
        }),
      ).kind,
    ).toBe("waiting");
  });

  test("no record (main's code predates it): only a served commit says ok", () => {
    expect(mainDeployState(readings({ record: { kind: "absent" } })).kind).toBe(
      "ok",
    );
    expect(
      mainDeployState(
        readings({
          record: { kind: "absent" },
          served: { commit: OLD, holds: false },
        }),
      ).kind,
    ).toBe("waiting");
  });

  test("the database step: a failed upgrade fails even while main serves the commit", () => {
    const at = (database: DeployRunEnd["database"]) =>
      mainDeployState(
        readings({
          record: { kind: "present", record: record(end({ database })) },
        }),
      );
    expect(
      at({ kind: "failed", stillServing: true, line: "failed at copy" }),
    ).toMatchObject({
      kind: "failed",
      step: "database",
      report: "pg-major-upgrade-failed",
    });
    // A standing block is named, never a refusal of a served commit.
    expect(at({ kind: "blocked", line: "not enough space" })).toMatchObject({
      kind: "ok",
      line: expect.stringContaining("not enough space"),
    });
    expect(at({ kind: "not-run", line: "gateway switching" }).kind).toBe(
      "waiting",
    );
    expect(at({ kind: "upgraded", line: "18 → 19" }).kind).toBe("ok");
    expect(at({ kind: "current", line: "on 18" }).kind).toBe("ok");
    expect(at(null).kind).toBe("ok");
  });

  test("a record from before the database step still parses", () => {
    const parsed = DeployRunRecordSchema.parse(record(end()));
    expect(parsed.ended?.database).toBeUndefined();
  });
});
