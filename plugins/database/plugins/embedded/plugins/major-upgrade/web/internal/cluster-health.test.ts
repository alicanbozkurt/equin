import { describe, expect, test } from "bun:test";
import {
  createDateFormatter,
  DEFAULT_DATE_FORMAT_PREFS,
} from "@plugins/fields/plugins/date/plugins/format/core/testing";
import type { ClusterStatus } from "../../core";
import { clusterHealth } from "./cluster-health";

const fmt = createDateFormatter(DEFAULT_DATE_FORMAT_PREFS);
const at = "2026-12-02T10:00:00.000Z";
const base: ClusterStatus = {
  clusterMajor: 18,
  declaredMajor: 18,
  status: null,
  failure: null,
  blocked: null,
};

describe("clusterHealth", () => {
  test("on the declared major: ok, naming it", () => {
    expect(clusterHealth(base, fmt)).toEqual({
      state: "ok",
      summary: "PostgreSQL 18",
    });
  });

  test("a window open: info, pulsing, with its step and the estimate", () => {
    expect(
      clusterHealth(
        {
          ...base,
          declaredMajor: 19,
          status: {
            state: "upgrading",
            from: 18,
            to: 19,
            step: "pg-upgrade",
            startedAt: at,
            pid: 1,
            attempt: 1,
            heldBackends: [],
            estimateSeconds: 190,
          },
        },
        fmt,
      ),
    ).toMatchObject({
      state: "info",
      transitioning: true,
      title: "Migrating PostgreSQL 18 → 19",
      summary: "about 4 minutes offline in all — now: pg-upgrade",
    });
  });

  test("a failure mark: attention with the step and --retry", () => {
    const h = clusterHealth(
      {
        ...base,
        declaredMajor: 19,
        failure: {
          from: 18,
          to: 19,
          step: "copy",
          error: "disk full\nmore",
          at,
        },
      },
      fmt,
    );
    expect(h.state).toBe("attention");
    expect(h.summary).toContain('At "copy"');
    expect(h.summary).toContain("disk full");
    expect(h.summary).not.toContain("more");
    expect(h.summary).toContain("--retry");
  });

  test("a block: attention with why", () => {
    expect(
      clusterHealth(
        {
          ...base,
          declaredMajor: 19,
          blocked: { from: 18, to: 19, why: "not enough space", at },
        },
        fmt,
      ),
    ).toMatchObject({
      state: "attention",
      title: "PostgreSQL 18 → 19 upgrade blocked",
    });
  });

  test("after an upgrade: info while the old data is kept, pulsing while analyzing", () => {
    const committed = {
      state: "committed" as const,
      from: 18,
      to: 19,
      at,
      windowMs: 120_000,
      oldDir: "/x/data-pg18",
      oldDirDeleteAfter: "2027-01-01T10:00:00.000Z",
      oldDirDeletedAt: null,
      analyze: "running" as const,
      fixups: "done" as const,
      pendingRestart: [],
    };
    const s = {
      ...base,
      clusterMajor: 19,
      declaredMajor: 19,
      status: committed,
    };
    expect(clusterHealth(s, fmt)).toMatchObject({
      state: "info",
      title: "PostgreSQL 19",
      transitioning: true,
    });
    const done = clusterHealth(
      { ...s, status: { ...committed, analyze: "done" } },
      fmt,
    );
    expect(done).not.toHaveProperty("transitioning");
    expect(done.summary).toContain("18's data kept until");
    expect(
      clusterHealth(
        {
          ...s,
          status: { ...committed, oldDirDeletedAt: "2027-01-01T11:00:00.000Z" },
        },
        fmt,
      ),
    ).toEqual({ state: "ok", summary: "PostgreSQL 19" });
  });

  test("behind the declared major with nothing recorded: pending", () => {
    expect(clusterHealth({ ...base, declaredMajor: 19 }, fmt)).toMatchObject({
      state: "info",
      summary: "Upgrade to 19 pending: main's next deploy runs it",
    });
  });
});
