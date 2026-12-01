import type { HealthStatus } from "@plugins/shell/plugins/health-report/web";
import type { EmailHopStatus } from "@plugins/apps/plugins/mail/plugins/health/core";

/**
 * The Mail app's step of the Email row, from the Mail verdict (`mailHealth`):
 * the same levels, the address as the step's role, and the verdict's summary
 * both as the step's note and as the row's line when this step explains it.
 * Not known yet is `pending`; unreadable (offline) is `unknown` — never green.
 */
export function mailAppHop(
  status: HealthStatus,
  address: string | null,
): EmailHopStatus {
  const role = address === null ? {} : { role: address };
  switch (status.state) {
    case "absent":
    case "not-applicable":
      return { level: "absent" };
    case "unknown":
      return status.summary === undefined
        ? { level: "pending" }
        : { level: "unknown", note: status.summary, ...role };
    case "ok":
    case "info":
    case "attention":
    case "critical":
      return {
        level: status.state,
        // The address is the step's role: the note leaves it out.
        note:
          address !== null && status.summary.startsWith(`${address} · `)
            ? status.summary.slice(address.length + 3)
            : status.summary,
        summary: status.summary,
        ...role,
        ...(status.title !== undefined ? { title: status.title } : {}),
        ...(status.state !== "ok" && status.transitioning === true
          ? { transitioning: true }
          : {}),
      };
  }
}
