import { useLive } from "@plugins/network/plugins/live/web";
import type { HealthStatus } from "@plugins/shell/plugins/health-report/web";
import { useDateFormatter } from "@plugins/fields/plugins/date/plugins/format/web";
import { clusterStatus } from "../../core";
import { clusterHealth } from "./cluster-health";

/** The Database cluster row: one small pushed value, its files watched on the server. */
export function useClusterHealth(): HealthStatus {
  const result = useLive(clusterStatus);
  const fmt = useDateFormatter();
  if (result.status === "unavailable")
    return { state: "not-applicable", summary: result.message };
  if (result.status === "loading") return { state: "unknown" };
  if (result.status === "error")
    return { state: "unknown", summary: "Couldn't read the database cluster" };
  return clusterHealth(result.data, fmt);
}
