import { watchConfig } from "@plugins/config_v2/server";
import { onClaudeCodeReady } from "@plugins/infra/plugins/claude-cli/plugins/availability/server";
import { mailSortingConfig } from "../../core";
import { onSortsQueued } from "../../server/internal/hold";
import { kickModel, kickModelNew, retryFailed } from "./model-job";
import { notifySortingStatus, watchClaudeForStatus } from "./status";

/**
 * Stage 2's listeners: Claude Code turning ready, its probes (the health
 * row), and the switch (the row appears or goes, and a queue left while it
 * was off — or by the last process — drains, with the messages that failed
 * under another ask; the watcher fires at once with the current value, so
 * this is also the boot's drain).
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
    // Claude Code can run again: what a failing call failed is tried once
    // more, and the queue drains.
    void retryFailed({ calls: true });
  });
  watchClaudeForStatus();
  // The row reads only the switch of this config: re-read when it moved, not
  // on the watcher's first call at boot (the row was never served another
  // value) nor on another field's edit.
  let enabled: boolean | undefined;
  watchConfig(mailSortingConfig, (values) => {
    if (enabled !== undefined && values.enabled !== enabled)
      notifySortingStatus();
    enabled = values.enabled;
    // At boot (and when the switch turns on): a message that failed under
    // another ask — this build changed the prompt or the schema — is tried
    // again; then what the last process left queued drains.
    void retryFailed({ calls: false });
  });
}
