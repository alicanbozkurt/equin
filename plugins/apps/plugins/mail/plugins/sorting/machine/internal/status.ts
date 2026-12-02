import { serveValue } from "@plugins/network/plugins/live/machine";
import { onClaudeCodeProbed } from "@plugins/infra/plugins/claude-cli/plugins/availability/server";
import { mailSortingStatus, type MailSortingStatus } from "../../core";
import { sortingEnabled } from "../../server/internal/deriver";
import { sortingCounts } from "../../server/internal/stage2";
import { _mailMessageSorts } from "../../server/internal/tables";

/**
 * Why the drain last found Claude Code unable to run (null: it could, or it
 * has not looked). Set by the job, which asks before every call; cleared by
 * a probe answering ready. Never probed here: the loader re-runs on every
 * probe, so a probe from it re-ran itself back to back while signed out.
 */
let claudeBlocked: string | null = null;

/** The drain's own reading of whether Claude Code can run (the job, before each call). */
export function noteClaudeReadiness(block: string | null): void {
  if (block === claudeBlocked) return;
  claudeBlocked = block;
  notifySortingStatus();
}

/**
 * What the drain's mail reads wait on now (null: none waits on the
 * provider's limit). Each waiting read holds an entry, so two lanes waiting
 * at once read as waiting until both end.
 */
const readWaits = new Map<symbol, string>();

/**
 * The `waiting` of a drain's mail read (`MailCallOptions.waiting`): shows
 * what it waits on in the status until the wait ends — so a drain crawling
 * behind Gmail's quota says so instead of reading as stuck.
 */
export function noteReadWait(on: string): () => void {
  const key = Symbol(on);
  const before = shownReadWait();
  readWaits.set(key, on);
  if (shownReadWait() !== before) notifySortingStatus();
  return () => {
    const held = shownReadWait();
    readWaits.delete(key);
    // Only when the row's text moves: a second lane waiting on the same
    // quota, or one of two ending, leaves it as it was.
    if (shownReadWait() !== held) notifySortingStatus();
  };
}

/** The wait the row shows: the longest-running one (null: none). */
function shownReadWait(): string | null {
  const [first = null] = readWaits.values();
  return first;
}

/** What the "Mail sorting" health row shows. */
async function status(): Promise<MailSortingStatus> {
  if (!sortingEnabled()) return { kind: "off" };
  return {
    kind: "on",
    ...(await sortingCounts()),
    claudeBlocked,
    readWait: shownReadWait(),
  };
}

export function blockReason(kind: string): string {
  switch (kind) {
    case "signed-out":
      return "Claude Code is signed out";
    case "sign-in-refused":
      return "Claude refused the computer's sign-in";
    default:
      return "Claude Code could not be checked";
  }
}

export const mailSortingStatusServed = serveValue(mailSortingStatus, {
  source: "external",
  changes: "notified",
  reads: {
    tables: [],
    reason:
      "the sorts' counts, which only stage 1 and stage 2 write, and Claude Code's status",
    notified: {
      relations: [_mailMessageSorts],
      reason:
        "stage 2 notifies this value after every write and every start and end of a wait on the mail provider; stage 1 never queues a message",
    },
  },
  loader: status,
});

/** Re-read the row (a stage-2 write, a Claude Code status move, the switch). */
export function notifySortingStatus(): void {
  mailSortingStatusServed.notify();
}

/** A probe answering ready clears the drain's "not ready" (notified only when it moved). */
export function watchClaudeForStatus(): () => void {
  return onClaudeCodeProbed((s) => {
    if (s.kind === "ready") noteClaudeReadiness(null);
  });
}
