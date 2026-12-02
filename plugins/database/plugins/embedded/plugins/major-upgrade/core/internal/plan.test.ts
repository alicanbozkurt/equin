import { describe, expect, test } from "bun:test";
import {
  cloneSpaceNeeded,
  copySpaceNeeded,
  planMajorUpgrade,
  type PlanFacts,
} from "./plan";
import { describeDowntime, estimateWindowSeconds } from "./estimate";
import { isBeforeCommit, recoveryFor, type UpgradeStatus } from "./records";
import { fixupsFor, defineMajorUpgradeFixup } from "./fixup";

const GB = 1024 ** 3;

const due: PlanFacts = {
  clusterMajor: 18,
  declaredMajor: 19,
  failureMark: null,
  missingTools: { from: [], to: [] },
  canClone: true,
  freeBytes: 100 * GB,
  dataBytes: 24 * GB,
  databases: 81,
  cores: 18,
};

describe("planMajorUpgrade", () => {
  test("no cluster yet, or the cluster on the declared major: current", () => {
    expect(planMajorUpgrade({ ...due, clusterMajor: null })).toEqual({
      kind: "current",
      major: null,
    });
    expect(planMajorUpgrade({ ...due, clusterMajor: 19 })).toEqual({
      kind: "current",
      major: 19,
    });
  });

  test("one major behind, tools there, room on a cloning disk: upgrade by clone", () => {
    const plan = planMajorUpgrade(due);
    expect(plan).toMatchObject({
      kind: "upgrade",
      from: 18,
      to: 19,
      mode: "clone",
      jobs: 18,
      databases: 81,
    });
    if (plan.kind !== "upgrade") throw new Error("unreachable");
    expect(plan.estimateSeconds).toBe(
      estimateWindowSeconds({
        databases: 81,
        dataBytes: 24 * GB,
        mode: "clone",
      }),
    );
  });

  test("a disk that cannot clone: a byte copy, which needs the data's size again", () => {
    const enough = copySpaceNeeded(24 * GB);
    expect(
      planMajorUpgrade({ ...due, canClone: false, freeBytes: enough }),
    ).toMatchObject({ kind: "upgrade", mode: "copy" });
    const short = planMajorUpgrade({
      ...due,
      canClone: false,
      freeBytes: enough - 1,
    });
    expect(short.kind).toBe("blocked");
    if (short.kind === "blocked")
      expect(short.why).toContain("not enough free disk space");
  });

  test("a cloning disk still needs room for the new catalogs", () => {
    const plan = planMajorUpgrade({
      ...due,
      freeBytes: cloneSpaceNeeded(24 * GB) - 1,
    });
    expect(plan.kind).toBe("blocked");
  });

  test("a failure mark blocks, naming the step and the retry", () => {
    const plan = planMajorUpgrade({
      ...due,
      failureMark: {
        from: 18,
        to: 19,
        step: "pg-upgrade",
        error: "boom\ndetail",
        at: "2027-02-01T00:00:00Z",
      },
    });
    expect(plan.kind).toBe("blocked");
    if (plan.kind === "blocked") {
      expect(plan.why).toContain('"pg-upgrade": boom.');
      expect(plan.why).toContain("--retry");
    }
  });

  test("a revert blocks too: it is not undone by the next run", () => {
    const plan = planMajorUpgrade({
      ...due,
      failureMark: {
        from: 18,
        to: 19,
        step: "reverted",
        error: "by hand",
        at: "x",
      },
    });
    expect(plan.kind === "blocked" && plan.why).toContain("reverted");
  });

  test("more than one major behind: blocked, with the manual path", () => {
    const plan = planMajorUpgrade({ ...due, clusterMajor: 17 });
    expect(plan.kind === "blocked" && plan.why).toContain("2 majors behind");
  });

  test("a cluster newer than main: blocked, never downgraded", () => {
    const plan = planMajorUpgrade({ ...due, clusterMajor: 20 });
    expect(plan.kind === "blocked" && plan.why).toContain("never downgraded");
  });

  test("a missing tool blocks, naming it and its major", () => {
    const plan = planMajorUpgrade({
      ...due,
      missingTools: { from: ["pg_resetwal"], to: [] },
    });
    expect(plan.kind === "blocked" && plan.why).toContain(
      "pg_resetwal (PostgreSQL 18)",
    );
  });
});

describe("the window estimate", () => {
  test("scales with the database count; a byte copy adds the data's size", () => {
    const one = estimateWindowSeconds({
      databases: 1,
      dataBytes: GB,
      mode: "clone",
    });
    const main = estimateWindowSeconds({
      databases: 81,
      dataBytes: 24 * GB,
      mode: "clone",
    });
    expect(one).toBeLessThan(60);
    // P0 measured 135 s for the window's upgrade steps on main; the estimate errs long.
    expect(main).toBeGreaterThan(135);
    expect(
      estimateWindowSeconds({
        databases: 81,
        dataBytes: 24 * GB,
        mode: "copy",
      }),
    ).toBeGreaterThan(main);
    expect(describeDowntime(one)).toBe("about a minute");
    expect(describeDowntime(main)).toBe(
      `about ${Math.ceil(main / 60)} minutes`,
    );
  });
});

describe("recoveryFor (an interrupted window)", () => {
  const open: UpgradeStatus & { state: "upgrading" } = {
    state: "upgrading",
    from: 18,
    to: 19,
    step: "pg-upgrade",
    startedAt: "x",
    pid: 1,
    attempt: 1,
    heldBackends: ["main"],
    estimateSeconds: 100,
  };
  test("the pointer on the new cluster: committed — finish", () => {
    expect(recoveryFor({ ...open, step: "fixups" }, 19)).toEqual({
      kind: "finish",
    });
  });
  test("still on the old cluster: retry once, then fail", () => {
    expect(recoveryFor(open, 18)).toEqual({ kind: "retry", attempt: 2 });
    expect(recoveryFor({ ...open, attempt: 2 }, 18).kind).toBe("fail");
  });
  test("a pointer on neither side fails loudly", () => {
    expect(recoveryFor(open, 17).kind).toBe("fail");
  });
  test("the commit step splits before from after", () => {
    expect(isBeforeCommit("install")).toBe(true);
    expect(isBeforeCommit("commit")).toBe(false);
    expect(isBeforeCommit("fixups")).toBe(false);
  });
});

describe("fixupsFor", () => {
  const f = (crossing: number) =>
    defineMajorUpgradeFixup({
      id: `f${crossing}`,
      crossing,
      why: "x",
      perDatabase: async () => {},
    });
  test("runs the fixups whose major the upgrade arrives at or crosses", () => {
    const all = [f(18), f(19), f(20)];
    expect(fixupsFor(all, 18, 19).map((x) => x.id)).toEqual(["f19"]);
    expect(fixupsFor(all, 19, 20).map((x) => x.id)).toEqual(["f20"]);
    expect(fixupsFor(all, 17, 19).map((x) => x.id)).toEqual(["f18", "f19"]);
  });
});
