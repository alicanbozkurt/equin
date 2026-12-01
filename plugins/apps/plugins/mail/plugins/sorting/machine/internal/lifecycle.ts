import { watchConfig } from "@plugins/config_v2/server";
import { mailCache } from "@plugins/apps/plugins/mail/plugins/cache/server";
import { onClaudeCodeReady } from "@plugins/infra/plugins/claude-cli/plugins/availability/server";
import { mailSortingConfig } from "../../core";
import { requeueFailed } from "../../server/internal/stage2";
import { onSortsQueued } from "../../server/internal/hold";
import { kickIfQueued, kickModel, kickModelNew } from "./model-job";
import { notifySortingStatus, watchClaudeForStatus } from "./status";

/** Claude Code can run again: failed messages are tried once more, and the queue drains. */
async function claudeReady(): Promise<void> {
  const threads = await requeueFailed();
  if (threads.length > 0) mailCache.derivedChanged(threads);
  await kickIfQueued();
}

/**
 * Stage 2's listeners: Claude Code turning ready, its probes (the health
 * row), and the switch (the row appears or goes, and a queue left while it
 * was off — or by the last process — drains; the watcher fires at once with
 * the current value, so this is also the boot's drain).
 */
export function startStage2(): void {
  // New mail held by stage 1 (inside the change sync): sorted at once in
  // its own lane; a hold that ran out: the drain. A listener cannot await:
  // an enqueue's failure is an unhandled rejection, reported as one.
  onSortsQueued((lane) => {
    void (lane === "new" ? kickModelNew() : kickModel());
  });
  onClaudeCodeReady(() => {
    // A listener cannot await: the re-queue's failure is an unhandled
    // rejection, reported as one.
    void claudeReady();
  });
  watchClaudeForStatus();
  watchConfig(mailSortingConfig, () => {
    notifySortingStatus();
    void kickIfQueued();
  });
}
