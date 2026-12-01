import { defineWarmup } from "@plugins/infra/plugins/warmup/server";
import {
  onEditedFilesLeasesChange,
  restoreEditedFilesLeases,
} from "../../server/internal/watch-edited-files";
import { createLeasesFileStore } from "./edited-files-leases";

const store = createLeasesFileStore();

/**
 * Save the leases to the file on every change, from this backend's onReady
 * on. A failed write rejects unhandled — reported by the host, never
 * swallowed.
 */
export function keepEditedFilesLeases(): void {
  onEditedFilesLeasesChange((records) => {
    void store.save(records);
  });
}

// The edited-files leases the previous backend of this namespace held — the
// checkouts viewed in its last 10 min, or whose agent just ended a turn —
// watched again once this one's restart replay has settled (a warm-up never
// runs inside it), so the person opening one reads a held list instead of
// waiting on a cold first pass. Before, every restart dropped them, and main
// restarts every 5–15 min on a busy day: 11 of the 15 person-waited loads on
// 2026-12-01 (04:00–20:45 UTC) came 5–463 s after a boot
// (report-1795772285-py2gf3). Bounded by the memo's linger (8 leases).
export const restoreEditedFilesLeasesWarmup = defineWarmup({
  name: "edited-files.restore-leases",
  description:
    "Watches again the checkouts whose edited-files list was kept warm before this backend restarted, so opening their conversation reads the list at once.",
  scope: "worktree",
  run: async () => {
    await restoreEditedFilesLeases(await store.load());
  },
});
