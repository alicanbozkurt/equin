import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { OutboxEntrySchema } from "@plugins/reports/plugins/outbox/plugins/file/core";
import { REPO_ROOT } from "@plugins/infra/plugins/paths/plugins/repo-root/core";
import {
  ServiceLogDetachedPayloadSchema,
  describeServiceLogDetached,
} from "./kind";

// The entry the gateway's Go writer produces (its own test asserts it builds
// exactly this): the cross-language contract, read by both sides.
const GOLDEN = join(
  REPO_ROOT,
  "gateway/testdata/service-log-detached-entry.json",
);

describe("service-log-detached", () => {
  test("the gateway's entry parses as an outbox entry of this kind", () => {
    const entry = OutboxEntrySchema.parse(
      JSON.parse(readFileSync(GOLDEN, "utf8")),
    );
    expect(entry.kind).toBe("service-log-detached");
    const d = ServiceLogDetachedPayloadSchema.parse(entry.data);
    expect(d.reason).toBe("no-writer");
    expect(describeServiceLogDetached(d)).toBe(
      "postgres's output does not reach its log sink; its log was last written 2026-11-17T21:04:09.000Z",
    );
  });

  test("a failed relay says how it ended", () => {
    const d = ServiceLogDetachedPayloadSchema.parse({
      service: "pgbouncer",
      reason: "relay-failed",
      relayExit: "exit status 1",
      relayError: "write /x/pgbouncer.log: no space left on device",
      sink: "/x/pgbouncer.fifo",
      logPath: "/x/pgbouncer.log",
      logLastWrittenAt: null,
      detectedAt: 0,
      logTail: [],
      logTailError: null,
    });
    expect(describeServiceLogDetached(d)).toBe(
      "pgbouncer's log relay failed (exit status 1); it has no log file",
    );
  });
});
