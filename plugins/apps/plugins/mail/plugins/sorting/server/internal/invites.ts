import { z } from "zod";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@plugins/database/server";
import { defineJob } from "@plugins/infra/plugins/jobs/server";
import {
  defineMailEnricher,
  mailCache,
  MailThreadUnavailableError,
} from "@plugins/apps/plugins/mail/plugins/cache/server";
import {
  messageId as toMessageId,
  type ThreadContent,
  type ThreadSummary,
} from "@plugins/apps/plugins/mail/plugins/provider/core";
import {
  addressDomain,
  dkimAligned,
  inviteOfIcs,
  isCalendarAttachment,
  isSortable,
  MAIL_INVITE_BYTES_MAX,
} from "../../core";
import { sortingEnabled } from "./deriver";
import { applyInvites } from "./invite-facts";
import { _mailInvites } from "./tables";
import { userZone } from "./zone";

// Calendar invites (`core/internal/invite.ts`): a received message's
// iCalendar attachment gives its event fact, read from the file — never the
// model's guess. Found by the Mail cache's enricher seam, so a thread is
// looked at once when it is read in full — new mail, and already-sorted mail
// the next time a view loads it (no backfill) — and read by a job: the cache
// awaits enrichers inside a thread's read (an open too), so the attachment
// fetch is never made there.

/** Calendar files tried per message (Google and Cal.com attach the same event twice). */
const PARTS_PER_MESSAGE_MAX = 3;

const InviteCandidateSchema = z.object({
  messageId: z.string(),
  /** The From's domain (DKIM-aligned): a UID is an event only within it. */
  senderDomain: z.string(),
  /** The message's date: a tie between revisions goes to the newer message. */
  sentAt: z.iso.datetime(),
  parts: z
    .array(z.object({ partId: z.string(), handle: z.string() }))
    .min(1)
    .max(PARTS_PER_MESSAGE_MAX),
});
export type InviteCandidate = z.infer<typeof InviteCandidateSchema>;

/**
 * The messages of a thread whose invite is read (pure): received mail
 * outside Spam and Trash (`isSortable`), signed (DKIM) by a domain aligned
 * with its From — an unaligned invite could be anyone's, so its message is
 * left to the model's reading of its text — with a calendar attachment no
 * larger than {@link MAIL_INVITE_BYTES_MAX}.
 */
export function inviteCandidates(
  content: ThreadContent,
  summary: ThreadSummary,
): InviteCandidate[] {
  const out: InviteCandidate[] = [];
  for (const m of content.messages) {
    const facts = summary.messages.find((x) => x.id === m.id);
    if (facts === undefined || !isSortable(facts)) continue;
    const from = m.from ?? facts.from;
    if (from === null || !dkimAligned(from.address, m.signedBy)) continue;
    const parts = m.attachments
      .filter((a) => isCalendarAttachment(a) && a.size <= MAIL_INVITE_BYTES_MAX)
      .slice(0, PARTS_PER_MESSAGE_MAX)
      .map((a) => ({ partId: a.ref.partId, handle: a.ref.handle }));
    if (parts.length === 0) continue;
    out.push({
      messageId: m.id as string,
      senderDomain: addressDomain(from.address),
      sentAt: m.date.toISOString(),
      parts,
    });
  }
  return out;
}

const InviteEnrichmentSchema = z.object({
  /** Messages whose invite this read queued for reading. */
  queued: z.number().int(),
});

export const inviteEnricher = defineMailEnricher({
  id: "invites",
  label: "Calendar invites",
  // Only a thread with files can carry one; the attachments enricher reads
  // the same threads, so this costs no extra body read.
  wants: (summary) => sortingEnabled() && summary.hasAttachments,
  derive: async (content, { accountId, summary }) => {
    const candidates = inviteCandidates(content, summary);
    if (candidates.length === 0) return { data: { queued: 0 } };
    // A reply re-derives the thread: an invite already read is not read again.
    const known = new Set(
      (
        await db
          .select({ messageId: _mailInvites.messageId })
          .from(_mailInvites)
          .where(
            and(
              eq(_mailInvites.accountId, accountId),
              inArray(
                _mailInvites.messageId,
                candidates.map((c) => c.messageId),
              ),
            ),
          )
      ).map((r) => r.messageId),
    );
    const todo = candidates.filter((c) => !known.has(c.messageId));
    if (todo.length > 0)
      await mailSortingInvitesJob.enqueue({
        accountId,
        threadId: summary.id as string,
        messages: todo,
      });
    return { data: { queued: todo.length } };
  },
  schema: InviteEnrichmentSchema,
});

export const mailSortingInvitesJob = defineJob({
  name: "mail-sorting.invites",
  description:
    "Reads the calendar invite attached to received mail (a booking, a meeting) so its event shows in Mail with its exact date — never added to a calendar by itself.",
  // One small attachment read per message, at the provider's speculative
  // priority (as the sorting model's body reads).
  hold: "seconds",
  input: z.object({
    accountId: z.string(),
    threadId: z.string(),
    messages: z.array(InviteCandidateSchema).max(100),
  }),
  event: z.never(),
  dedup: "none",
  run: async ({ input }) => {
    await readInvites(input.accountId, input.messages);
  },
});

/**
 * Reads each candidate's calendar file (the first that is an event wins),
 * stores the invites and puts their facts on the sorts. A message whose file
 * is not a usable invite stores nothing: the model's reading stands.
 */
export async function readInvites(
  accountId: string,
  messages: readonly InviteCandidate[],
): Promise<void> {
  const zone = userZone();
  const rows: (typeof _mailInvites.$inferInsert)[] = [];
  for (const m of messages) {
    for (const p of m.parts) {
      let bytes: Uint8Array;
      try {
        bytes = await mailCache.attachmentBytes(
          accountId,
          {
            messageId: toMessageId(m.messageId),
            partId: p.partId,
            handle: p.handle,
          },
          { priority: "speculative" },
        );
      } catch (err) {
        // The message was deleted since: nothing to read.
        if (err instanceof MailThreadUnavailableError && err.reason === "gone")
          break;
        throw err;
      }
      if (bytes.byteLength > MAIL_INVITE_BYTES_MAX) continue;
      const read = inviteOfIcs(new TextDecoder().decode(bytes), zone);
      if (!read.ok) continue;
      rows.push({
        accountId,
        messageId: m.messageId,
        senderDomain: m.senderDomain,
        uid: read.invite.uid,
        sequence: read.invite.sequence,
        cancelled: read.invite.cancelled,
        fact: read.invite.fact,
        sentAt: new Date(m.sentAt),
      });
      break;
    }
  }
  if (rows.length === 0) return;
  const threads = await db.transaction(async (tx) => {
    await tx.insert(_mailInvites).values(rows).onConflictDoNothing();
    return applyInvites(
      tx,
      accountId,
      rows.map((r) => r.messageId),
    );
  });
  if (threads.length > 0) mailCache.derivedChanged(threads);
}
