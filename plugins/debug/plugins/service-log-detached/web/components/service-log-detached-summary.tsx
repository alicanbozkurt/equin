import type { Report } from "@plugins/reports/core";
import { Inline } from "@plugins/primitives/plugins/css/plugins/inline/web";
import { Badge } from "@plugins/primitives/plugins/css/plugins/badge/web";
import { ServiceLogDetachedPayloadSchema } from "../../core";

// One-line summary for Debug → Reports, e.g. "`postgres` output not relayed ·
// log last written 2026-11-17T21:04:09.000Z".
export function ServiceLogDetachedSummary({ report }: { report: Report }) {
  const parsed = ServiceLogDetachedPayloadSchema.safeParse(report.data);
  if (!parsed.success) return <>{report.message}</>;
  const d = parsed.data;
  return (
    <Inline gap="xs">
      <Badge variant="attention" mono>
        {d.service}
      </Badge>
      <span>
        {d.reason === "no-writer"
          ? "output not relayed into its log"
          : `log relay failed (${d.relayExit})`}
      </span>
      <span className="text-muted-foreground">
        {d.logLastWrittenAt === null
          ? "no log file"
          : `log last written ${new Date(d.logLastWrittenAt).toISOString()}`}
      </span>
    </Inline>
  );
}
