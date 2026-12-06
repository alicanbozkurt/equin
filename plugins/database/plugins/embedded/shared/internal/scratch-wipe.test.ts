import { describe, expect, it } from "bun:test";
import { scratchWipe } from "./scratch-wipe";

const BOOT = Date.parse("2026-12-06T08:00:00Z");

describe("scratchWipe", () => {
  it("keeps a cluster shut down cleanly (no postmaster.pid)", () => {
    expect(
      scratchWipe({
        major: 18,
        declaredMajor: 18,
        stalePidFileMtimeMs: null,
        bootedAtMs: BOOT,
      }),
    ).toEqual({ wipe: false });
  });

  it("keeps a cluster whose postmaster died with the OS up", () => {
    expect(
      scratchWipe({
        major: 18,
        declaredMajor: 18,
        stalePidFileMtimeMs: BOOT + 3_600_000,
        bootedAtMs: BOOT,
      }),
    ).toEqual({ wipe: false });
  });

  it("wipes a cluster whose postmaster ran when the machine went down", () => {
    const decided = scratchWipe({
      major: 18,
      declaredMajor: 18,
      stalePidFileMtimeMs: BOOT - 3_600_000,
      bootedAtMs: BOOT,
    });
    expect(decided.wipe).toBe(true);
  });

  it("wipes a cluster of another major instead of upgrading it", () => {
    const decided = scratchWipe({
      major: 17,
      declaredMajor: 18,
      stalePidFileMtimeMs: null,
      bootedAtMs: BOOT,
    });
    expect(decided).toMatchObject({ wipe: true });
  });

  it("has nothing to wipe before the first initdb", () => {
    expect(
      scratchWipe({
        major: null,
        declaredMajor: 18,
        stalePidFileMtimeMs: BOOT - 1,
        bootedAtMs: BOOT,
      }),
    ).toEqual({ wipe: false });
  });
});
