import { ReportKind, type ReportRow } from "@plugins/reports/server";
import {
  UNUSUAL_REFUSAL_KIND,
  UNUSUAL_REFUSAL_RULE,
  UnusualRefusalPayloadSchema,
  unusualRefusalMessage,
  type UnusualRefusalPayload,
} from "@plugins/debug/plugins/http-refusals/core";

const stamp = (t: number) =>
  `${new Date(t).toISOString().slice(0, 19).replace("T", " ")} UTC`;

function callerOf(s: UnusualRefusalPayload["samples"][number]): string {
  if (!s.caller) return "caller not logged";
  return s.caller.via === undefined
    ? s.caller.principal
    : `${s.caller.principal} (${s.caller.via})`;
}

/** The `unusual-refusal` report kind — see the plugin's CLAUDE.md § "Unusual refusals". */
export const unusualRefusalKind = ReportKind({
  kind: UNUSUAL_REFUSAL_KIND,
  schema: UnusualRefusalPayloadSchema,
  // One row per key: a key's later episodes are occurrences of the same report.
  fingerprint: (d: UnusualRefusalPayload) => d.key,
  meta: {
    tag: "[http-refusals]",
    notif: "An endpoint is refusing requests in a new or unusual way",
    variant: "warning",
    category: "error",
  },
  renderTask: (row: ReportRow) => {
    const d = UnusualRefusalPayloadSchema.parse(row.data);
    return {
      title: unusualRefusalMessage(d),
      description: [
        unusualRefusalMessage(d),
        "",
        `- Route: \`${d.route}\``,
        `- Status: ${d.status}`,
        `- Kind (from the body): ${d.kind === null ? "none named" : `\`${d.kind}\``}`,
        d.trigger === "new"
          ? `- In the last hour: ${d.windowCount}; previous one: ${d.previousSeen === null ? "never, in this database" : stamp(d.previousSeen)}`
          : `- In the last hour: ${d.windowCount}; normal busy hour (95th percentile of its hours over the last 7 days): ${d.normalBusyHour ?? 0}; threshold: ${d.threshold ?? 0}`,
        "",
        "Latest refusals (newest last):",
        ...d.samples.map(
          (s) =>
            `- ${stamp(s.t)} \`${s.path}\` — ${callerOf(s)} — ${s.message === null ? "(empty body)" : `\`${s.message.slice(0, 200).replace(/`/g, "'")}\``}`,
        ),
        "",
        `Rule: ${UNUSUAL_REFUSAL_RULE}`,
        "",
        "Every line is in this worktree's `logs/http-refusals.jsonl` (Debug → Logs → http-refusals). Find out whether the server refused on purpose and a caller is wrong (a stale tab, a mis-built URL, a client on another protocol version), or the refusal itself is the bug. A deliberate refusal needs no change: once it is part of the last 7 days it stops being reported.",
      ].join("\n"),
    };
  },
});
