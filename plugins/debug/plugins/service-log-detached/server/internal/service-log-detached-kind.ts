import { ReportKind } from "@plugins/reports/server";
import type { ReportRow } from "@plugins/reports/server";
import { gatewayLogs } from "@plugins/infra/plugins/launcher/plugins/gateway-logs/data-dirs";
import {
  ServiceLogDetachedPayloadSchema,
  describeServiceLogDetached,
  type ServiceLogDetachedPayload,
} from "../../core";

// The `service-log-detached` kind, filed by the gateway's watchdog
// (gateway/log_sink.go) when a supervised service's output cannot be relayed
// into its log. One row per service and reason: every gateway generation
// files it once while it lasts (a handover is a new generation), and those
// collapse onto one row whose `count` says how many.
export const serviceLogDetachedKind = ReportKind({
  kind: "service-log-detached",
  schema: ServiceLogDetachedPayloadSchema,
  fingerprint: (d: ServiceLogDetachedPayload) =>
    `service-log-detached:${d.service}:${d.reason}`,
  meta: {
    tag: "[service-log-detached]",
    notif: "A service's log is not recorded",
    variant: "warning",
    category: "error",
  },
  renderTask: (row: ReportRow) => {
    const d = ServiceLogDetachedPayloadSchema.parse(row.data);
    return {
      title: `[service-log-detached] ${describeServiceLogDetached(d)}`,
      description: renderDescription(row, d),
    };
  },
});

function fenced(lines: readonly string[]): string[] {
  return ["```", ...(lines.length > 0 ? lines : ["(nothing)"]), "```"];
}

function renderDescription(
  row: ReportRow,
  d: ServiceLogDetachedPayload,
): string {
  const lines: string[] = [];
  lines.push(`**${describeServiceLogDetached(d)}**`);
  lines.push("");
  if (d.reason === "no-writer") {
    lines.push(
      `The supervised service \`${d.service}\` answers, but its daemon does not ` +
        `write into its log sink (\`${d.sink}\`): a relay the gateway started to ` +
        `read the sink found no process writing into it. So the daemon's output ` +
        `goes elsewhere — almost always it was started by a gateway from before ` +
        `the sink, onto an anonymous pipe whose one reader cannot be replaced. ` +
        `If that reader is gone (killed, crashed), every line the daemon writes ` +
        `is dropped; compare the log's last write below with now.`,
    );
    lines.push("");
    lines.push(
      `**What to do:** only restarting \`${d.service}\` moves it onto its sink ` +
        `(the gateway's watchdog then keeps it read across relay deaths and ` +
        `gateway restarts). For Postgres or PgBouncer that drops every ` +
        `connection on the machine for a few seconds — **the user's call: ask, ` +
        `never restart main's database yourself.**`,
    );
  } else {
    lines.push(
      `The relay reading \`${d.service}\`'s log sink (\`${d.sink}\`) failed by ` +
        `itself (${d.relayExit}), so the gateway stopped starting new ones for ` +
        `it: one would fail the same way every watchdog tick. Until the cause ` +
        `is fixed and the service's next start, its lines are dropped.`,
    );
    lines.push("");
    lines.push("**What the relay said:**");
    lines.push("");
    lines.push(
      ...fenced(d.relayError === null ? [] : d.relayError.split("\n")),
    );
  }
  lines.push("");
  lines.push(`**Its last log lines** (\`${d.logPath}\`):`);
  lines.push("");
  lines.push(
    ...(d.logTailError === null
      ? fenced(d.logTail)
      : [`The gateway could not read it: ${d.logTailError}`]),
  );
  lines.push("");
  lines.push(
    `The gateway's \`gateway.log\` (\`${gatewayLogs.file("gateway.log")}\`) has ` +
      `the watchdog's own lines (\`log relay\`).`,
  );
  lines.push("");
  lines.push(`**Service:** \`${d.service}\``);
  if (d.logLastWrittenAt !== null)
    lines.push(
      `**Log last written:** ${new Date(d.logLastWrittenAt).toISOString()}`,
    );
  lines.push(`**Detected:** ${new Date(d.detectedAt).toISOString()}`);
  lines.push("");
  lines.push(`**Occurrences:** ${row.count}`);
  lines.push(`**First seen:** ${row.firstSeenAt.toISOString()}`);
  lines.push(`**Last seen:** ${row.lastSeenAt.toISOString()}`);
  return lines.join("\n");
}
