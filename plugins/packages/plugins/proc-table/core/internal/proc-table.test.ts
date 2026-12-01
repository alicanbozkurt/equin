import { describe, expect, test } from "bun:test";
import {
  BACKGROUND_PRIORITY,
  demoteToBackground,
  processArgv0,
  processPath,
  readProcessTable,
  schedulingPriority,
} from "./proc-table";

describe.if(process.platform === "darwin")("proc-table (macOS)", () => {
  test("lists this process with its parent, priority and CPU time", () => {
    const table = readProcessTable();
    if (table.kind !== "read") throw new Error(table.reason);
    const self = table.processes.find((p) => p.pid === process.pid);
    expect(self).toBeDefined();
    expect(self!.ppid).toBe(process.ppid);
    expect(self!.uid).toBe(process.getuid!());
    expect(schedulingPriority(process.pid)).toBeGreaterThan(0);
    expect(self!.cpuNs).toBeGreaterThan(0);
    expect(self!.startUs).toBeGreaterThan(1.7e15);
  });

  test("processPath names this process's executable, processArgv0 its argv[0]", () => {
    expect(processPath(process.pid)).toBe(process.execPath);
    expect(processArgv0(process.pid)).toBe(process.argv0);
  });

  test("demoteToBackground puts a child in darwinbg, read back", async () => {
    const child = Bun.spawn(["/bin/sleep", "30"]);
    try {
      const out = demoteToBackground(child.pid);
      // A test run from an agent session is darwinbg already, and so is its child.
      expect(["demoted", "already-background"]).toContain(out.kind);
      expect(schedulingPriority(child.pid)).toBeLessThanOrEqual(
        BACKGROUND_PRIORITY,
      );
    } finally {
      child.kill();
      await child.exited;
    }
  });

  test("a pid that names nothing is gone", () => {
    expect(demoteToBackground(999_999).kind).toBe("gone");
    expect(processPath(999_999)).toBeNull();
    expect(processArgv0(999_999)).toBeNull();
    expect(schedulingPriority(999_999)).toBeNull();
  });
});

describe.if(process.platform !== "darwin")("proc-table (elsewhere)", () => {
  test("says it cannot read", () => {
    expect(readProcessTable().kind).toBe("unsupported");
    expect(demoteToBackground(process.pid).kind).toBe("unsupported");
  });
});
