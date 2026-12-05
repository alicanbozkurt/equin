import { defineReportSink } from "@plugins/primitives/plugins/report-sink/core";
import type { ResourceError } from "../core";
import { ForcedReadFailure } from "./forced-read";

/**
 * One live read that started failing: emitted by `NotificationsClient` when a
 * `(key, params)` tuple's error goes from none to set — ONCE per tuple per
 * failure episode, however many hooks observe it (the client watches the query
 * cache, not the hooks). A caller that ignores its `error` arm therefore still
 * produces a loud signal.
 *
 * Policy-free, like the sibling sinks: live-state only emits; the
 * `reports/resource-errors` collector decides what becomes a report (a
 * `client-outdated` failure is the Reload advice's job, not a bug report).
 * `live-state` must never import `reports`.
 */
export interface ResourceErrorInfo {
  key: string;
  params: Record<string, string>;
  error: ResourceError;
}

export const resourceErrorReportSink = defineReportSink<ResourceErrorInfo>(
  "network/plugins/live/plugins/live-state:resourceErrorReportSink",
);

/**
 * Hand one failing read to `resourceErrorReportSink` — THE way the client
 * reports a read failure (never `resourceErrorReportSink.emit` directly), so
 * no report site can forget what is never a failure: a forced read's
 * `ForcedReadFailure` (an automation script's choice, live-state CLAUDE.md,
 * *Forced reads*) is drawn and counted, never reported. Answers whether it
 * was reported.
 */
export function reportReadFailure(info: ResourceErrorInfo): boolean {
  if (info.error.cause instanceof ForcedReadFailure) return false;
  resourceErrorReportSink.emit(info);
  return true;
}

/** A tuple currently failing, as the health report's row counts them. */
export interface FailingResource {
  key: string;
  params: Record<string, string>;
  error: ResourceError;
}
