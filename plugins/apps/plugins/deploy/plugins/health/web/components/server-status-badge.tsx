import { StatusDot } from "@plugins/primitives/plugins/css/plugins/status-dot/web";
import type { StatusTone } from "@plugins/primitives/plugins/css/plugins/badge/web";
import { Text } from "@plugins/primitives/plugins/css/plugins/text/web";
import { Stack } from "@plugins/primitives/plugins/css/plugins/spacing/web";
import type { ServerHealthRow } from "../../shared";

export type ServerStatus = "unknown" | "online" | "offline";

/**
 * The one derivation of a server's status, from the one fact that decides it —
 * the last probe's `ok`: no probe row (`null`) → never checked (`unknown`), a
 * successful probe → `online`, anything else → `offline`.
 */
export function statusOfOk(ok: boolean | null): ServerStatus {
  if (ok === null) return "unknown";
  return ok ? "online" : "offline";
}

/** {@link statusOfOk} of a probe row (`undefined`: never probed). */
export function serverStatus(row: ServerHealthRow | undefined): ServerStatus {
  return statusOfOk(row ? row.ok : null);
}

/** What each server status means, as a status tone, and its words. */
const styles: Record<ServerStatus, { tone: StatusTone; label: string }> = {
  online: { tone: "success", label: "Online" },
  offline: { tone: "failed", label: "Offline" },
  unknown: { tone: "neutral", label: "Unknown" },
};

/** The status as a bare dot, labelled for assistive tech (a sidebar row). */
export function ServerStatusDot({ status }: { status: ServerStatus }) {
  const { tone, label } = styles[status];
  return (
    <span role="img" aria-label={label} title={label}>
      <StatusDot tone={tone} />
    </span>
  );
}

export function ServerStatusBadge({ status }: { status: ServerStatus }) {
  const { tone, label } = styles[status];
  return (
    <Stack as="span" direction="row" align="center" gap="xs">
      <StatusDot tone={tone} className="inline-block" />
      <Text as="span" variant="caption">
        {label}
      </Text>
    </Stack>
  );
}
