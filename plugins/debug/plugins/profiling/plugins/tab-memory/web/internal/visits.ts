import {
  MAX_VISITS_PER_SAMPLE,
  type RouteVisit,
  type TabMemorySample,
} from "../../core";

/**
 * The routes this page entered since its last sample went out. One per page
 * (the recorder mounts once, at `Core.Root`).
 */
let pending: RouteVisit[] = [];
let dropped = 0;

/** The page entered `route` (`at` epoch ms). */
export function recordVisit(route: string, at: number): void {
  pending.push({ t: at, route: route.slice(0, 500) });
  if (pending.length > MAX_VISITS_PER_SAMPLE) {
    dropped += pending.length - MAX_VISITS_PER_SAMPLE;
    pending = pending.slice(-MAX_VISITS_PER_SAMPLE);
  }
}

/**
 * Hands the pending visits to a sample. `restore` puts them back in front of
 * any recorded since, for a sample that never reached the server — visits,
 * unlike the page's figures, are not re-read by the next sample.
 */
export function drainVisits(): {
  visits: Pick<TabMemorySample, "visits" | "visitsDropped">;
  restore: () => void;
} {
  const taken = pending;
  const takenDropped = dropped;
  pending = [];
  dropped = 0;
  return {
    visits: { visits: taken, visitsDropped: takenDropped },
    restore: () => {
      const merged = [...taken, ...pending];
      const over = Math.max(0, merged.length - MAX_VISITS_PER_SAMPLE);
      pending = merged.slice(over);
      dropped += takenDropped + over;
    },
  };
}
