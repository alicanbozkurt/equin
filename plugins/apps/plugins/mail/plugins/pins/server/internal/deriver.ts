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
 * A mark (lock or pin) ends when its thread leaves the Inbox (Done, Delete, Spam — here or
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

/** Each thread's `locked` and `pinned`: a mark held while the thread is in the Inbox. */
async function markedRows(
  accountId: string,
  summaries: readonly ThreadSummary[],
): Promise<ReadonlyMap<string, Partial<MailDerivedRow>>> {
  const out = new Map<string, Partial<MailDerivedRow>>();
  if (summaries.length === 0) return out;
  const marks = new Map(
    (
      await db
        .select({
          threadId: _mailPins.threadId,
          locked: _mailPins.locked,
          pinned: _mailPins.pinned,
        })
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
    ).map((r) => [r.threadId, r]),
  );
  for (const s of summaries) {
    const m = inInbox(s) ? marks.get(s.id) : undefined;
    out.set(s.id, {
      locked: m?.locked === true,
      pinned: m?.pinned === true,
    });
  }
  return out;
}

/** Pins' row deriver: the Locked and Pinned columns of every thread row. */
export const pinsDeriver = defineMailRowDeriver({
  id: "pins",
  label: "Pins",
  reads: {
    tables: [_mailPins],
    reason:
      "a mark is written only by POST /api/mail/pins, which notifies its thread (mailCache.derivedChanged), and dropped inside the cache's own summary writes",
  },
  summarized: endPins,
  rows: markedRows,
});
