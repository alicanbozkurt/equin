import { and, eq, inArray } from "drizzle-orm";
import { db } from "@plugins/database/server";
import { defineMailRowDeriver } from "@plugins/apps/plugins/mail/plugins/cache/server";
import type { MailDerivedRow } from "@plugins/apps/plugins/mail/plugins/cache/core";
import {
  roleMailboxId,
  type ThreadSummary,
} from "@plugins/apps/plugins/mail/plugins/provider/core";
import { _mailPins } from "./tables";

const INBOX = roleMailboxId("inbox");

const inInbox = (s: ThreadSummary) => s.mailboxes.includes(INBOX);

/**
 * A pin ends when its thread leaves the Inbox (Done, Delete, Spam — here or
 * in the provider's own app): every summary the cache writes of a thread out
 * of the Inbox drops its pin. Until that summary is read (a triage op writes
 * the cache directly; the sync step re-reads the thread once the provider has
 * it), `rows` already answers false for a thread out of the Inbox.
 */
async function endPins(
  accountId: string,
  summaries: readonly ThreadSummary[],
): Promise<void> {
  const out = summaries.filter((s) => !inInbox(s)).map((s) => s.id as string);
  if (out.length === 0) return;
  await db
    .delete(_mailPins)
    .where(
      and(eq(_mailPins.accountId, accountId), inArray(_mailPins.threadId, out)),
    );
}

/** Each thread's `pinned`: a pin held while the thread is in the Inbox. */
async function pinnedRows(
  accountId: string,
  summaries: readonly ThreadSummary[],
): Promise<ReadonlyMap<string, Partial<MailDerivedRow>>> {
  const out = new Map<string, Partial<MailDerivedRow>>();
  if (summaries.length === 0) return out;
  const pinned = new Set(
    (
      await db
        .select({ threadId: _mailPins.threadId })
        .from(_mailPins)
        .where(
          and(
            eq(_mailPins.accountId, accountId),
            inArray(
              _mailPins.threadId,
              summaries.map((s) => s.id as string),
            ),
          ),
        )
    ).map((r) => r.threadId),
  );
  for (const s of summaries) {
    out.set(s.id, { pinned: inInbox(s) && pinned.has(s.id) });
  }
  return out;
}

/** Pins' row deriver: the Pinned column of every thread row. */
export const pinsDeriver = defineMailRowDeriver({
  id: "pins",
  label: "Pins",
  reads: {
    tables: [_mailPins],
    reason:
      "a pin is written only by POST /api/mail/pins, which notifies its thread (mailCache.derivedChanged), and dropped inside the cache's own summary writes",
  },
  summarized: endPins,
  rows: pinnedRows,
});
