import { useLive } from "@plugins/network/plugins/live/web";
import { useNow } from "@plugins/primitives/plugins/relative-time/web";
import type { HealthStatus } from "@plugins/shell/plugins/health-report/web";
import { mailSortingStatus } from "../../core";
import { sortingHealth } from "./status-view";

/** The row's `useStatus`: the pushed status, judged against a clock re-read each half minute (the 5-minute wait). */
export function useSortingHealth(): HealthStatus {
  return sortingHealth(useLive(mailSortingStatus), useNow(30_000));
}
