import type { HealthStatus } from "@plugins/shell/plugins/health-report/web";
import { emailFlow, type EmailFlow as Flow } from "../../core";
import { EmailFlow } from "../slots";
import { useHopStatuses } from "./store";

/**
 * The Email row as it stands: every contributed step with its published
 * verdict — one that has not reported yet is `pending`, never green.
 */
export function useEmailFlow(): Flow {
  const hops = EmailFlow.Hop.useContributions();
  const statuses = useHopStatuses();
  return emailFlow(
    hops.map((h) => ({
      hop: h.hop,
      name: h.name,
      status: statuses[h.hop] ?? { level: "pending" },
    })),
  );
}

/** The Email row's `useStatus`. */
export function useEmailHealth(): HealthStatus {
  return useEmailFlow().status;
}
