import { z } from "zod";
import { CrashTailSchema } from "@plugins/debug/plugins/backend-crash/core";

// The jsonb payload of a `service-log-detached` report. Written by the
// GATEWAY (Go, gateway/log_sink.go `serviceLogDetached`) into the report
// outbox, so this schema is a cross-language contract:
// gateway/testdata/service-log-detached-entry.json is what the Go writer
// produces, and kind.test.ts parses it with this schema. Strict: a field the
// Go writer adds must be added here too.
export const ServiceLogDetachedPayloadSchema = z.strictObject({
  /** The service's name in the supervisor's config (`postgres`, `pgbouncer`). */
  service: z.string(),
  /**
   * `no-writer`: the daemon does not write into its log sink, so no relay can
   * read its output; `relay-failed`: the relay reading it failed by itself.
   */
  reason: z.enum(["no-writer", "relay-failed"]),
  /** How the relay that found it ended (`exit status 3`). */
  relayExit: z.string(),
  /** What that relay said on stderr; null when nothing. */
  relayError: z.string().nullable(),
  /** The named pipe the daemon should write into. */
  sink: z.string(),
  /** The service's log channel. */
  logPath: z.string(),
  /** Epoch ms the log file was last written; null when there is no file. */
  logLastWrittenAt: z.number().nullable(),
  /** Epoch ms the gateway found it. */
  detectedAt: z.number(),
  /** The log's last lines, oldest first. */
  logTail: CrashTailSchema,
  /** Why the log could not be read (logTail is then empty); null when read. */
  logTailError: z.string().nullable(),
});
export type ServiceLogDetachedPayload = z.infer<
  typeof ServiceLogDetachedPayloadSchema
>;

/** One line: `postgres's output is not relayed; its log was last written …`. */
export function describeServiceLogDetached(
  d: ServiceLogDetachedPayload,
): string {
  const since =
    d.logLastWrittenAt === null
      ? "it has no log file"
      : `its log was last written ${new Date(d.logLastWrittenAt).toISOString()}`;
  return d.reason === "no-writer"
    ? `${d.service}'s output does not reach its log sink; ${since}`
    : `${d.service}'s log relay failed (${d.relayExit}); ${since}`;
}
