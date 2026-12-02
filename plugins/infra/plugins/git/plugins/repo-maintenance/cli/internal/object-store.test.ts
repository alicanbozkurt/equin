import { describe, expect, test } from "bun:test";
import {
  describeCounts,
  judgeLockHolders,
  maintenanceWasSkipped,
  parseCountObjects,
} from "./object-store";

// The shared repo's own output on 2026-12-01, before the first run.
const BEFORE = `count: 102021
size: 1720144
in-pack: 626519
packs: 35
size-pack: 375879
prune-packable: 3190
garbage: 0
size-garbage: 0
`;

describe("parseCountObjects", () => {
  test("reads loose and pack counts", () => {
    expect(parseCountObjects(BEFORE)).toEqual({
      loose: 102021,
      looseKiB: 1720144,
      packs: 35,
      packKiB: 375879,
      garbage: 0,
      garbageKiB: 0,
    });
    expect(describeCounts(parseCountObjects(BEFORE))).toBe(
      "102021 loose objects (1680 MiB), 35 packs (367 MiB)",
    );
  });

  test("a missing field throws instead of reading as zero", () => {
    expect(() => parseCountObjects("count: 3\nsize: 1\n")).toThrow(/packs/);
  });
});

describe("judgeLockHolders", () => {
  test("a read-write opener is a live holder", () => {
    // git holding objects/maintenance.lock during a run (fd 3, mode u).
    expect(
      judgeLockHolders({ exitCode: 0, stdout: "p19004\nf3\nau\n", stderr: "" }),
    ).toEqual({ kind: "held", pids: ["19004"] });
  });
  test("read-only openers (file watchers) do not hold it", () => {
    // What lsof said of a file under .git on 2026-12-02: the gateway and
    // main's backend, both read-only.
    expect(
      judgeLockHolders({
        exitCode: 0,
        stdout: "p1389\nf522\nar\np13338\nf10\nar\n",
        stderr: "",
      }),
    ).toEqual({ kind: "free" });
    expect(
      judgeLockHolders({
        exitCode: 0,
        stdout: "p1389\nf522\nar\np19004\nf3\nau\n",
        stderr: "",
      }),
    ).toEqual({ kind: "held", pids: ["19004"] });
  });
  test("exit 1 with no output: nobody has it open", () => {
    expect(judgeLockHolders({ exitCode: 1, stdout: "", stderr: "" })).toEqual({
      kind: "free",
    });
  });
  test("an lsof error or an unreadable answer is not read as free", () => {
    expect(
      judgeLockHolders({
        exitCode: 1,
        stdout: "",
        stderr: "lsof: status error on /x: No such file or directory\n",
      }),
    ).toEqual({ kind: "unknown" });
    expect(judgeLockHolders({ exitCode: 0, stdout: "", stderr: "" })).toEqual({
      kind: "unknown",
    });
    expect(
      judgeLockHolders({ exitCode: 0, stdout: "p1\nf3\n", stderr: "" }),
    ).toEqual({ kind: "unknown" });
  });
});

describe("maintenanceWasSkipped", () => {
  test("recognises git's skip warning", () => {
    expect(
      maintenanceWasSkipped(
        "warning: lock file '/r/.git/objects/maintenance' exists, skipping maintenance\n",
      ),
    ).toBe(true);
    expect(maintenanceWasSkipped("Enumerating objects: 12, done.\n")).toBe(
      false,
    );
  });
});
