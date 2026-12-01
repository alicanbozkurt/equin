import { watchConfig } from "@plugins/config_v2/server";
import { mailCache } from "@plugins/apps/plugins/mail/plugins/cache/server";
import { onClaudeCodeReady } from "@plugins/infra/plugins/claude-cli/plugins/availability/server";
import { mailSortingConfig } from "../../core";
import { requeueFailed } from "../../server/internal/stage2";
import { kickIfQueued, kickModel } from "./model-job";
import { notifySortingStatus, watchClaudeForStatus } from "./status";

/** Claude Code can run again: failed messages are tried once more, and the queue drains. */
async function claudeReady(): Promise<void> {
  const threads = await requeueFailed();
  if (threads.length > 0) mailCache.derivedChanged(threads);
  await kickModel();
}

/**
 * Stage 2's listeners: Claude Code turning ready, its probes (the health
 * row), and the switch (the row appears or goes, and a queue left while it
 * was off — or by the last process — drains; the watcher fires at once with
 * the current value, so this is also the boot's drain).
 */
export function startStage2(): void {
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
