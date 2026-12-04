import { and, asc, eq, inArray, or, sql } from "drizzle-orm";
import type { Db } from "@plugins/database/server";
import {
  inviteFacts,
  mergeInviteFact,
  type MailFact,
  type MailInviteFact,
} from "../../core";
import { _mailInvites, _mailMessageSorts } from "./tables";

type DbTx = Parameters<Parameters<Db["transaction"]>[0]>[0];

/** A stable spelling of a fact, for "did it change" (jsonb does not keep key order). */
function factKey(f: MailFact | null): string {
  return JSON.stringify(f, (_k, v: unknown) =>
    v !== null && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(
          Object.entries(v as Record<string, unknown>).sort(([a], [b]) =>
            a < b ? -1 : a > b ? 1 : 0,
          ),
        )
      : v,
  );
}

/**
 * Puts the invites of `messageIds`' events on their sorts, in `tx`: every
 * message carrying a revision of the same event (its UID, across threads)
 * is weighed (`inviteFacts`) — the latest revision's message gets the
 * event as its fact (over a booking the model saw: `mergeInviteFact`), the
 * others none, and none at all once it was cancelled. Each such sort is
 * marked `fact_by: invite`. A message with no sort row yet gets it when
 * stage 1 writes one (which calls this). Answers the threads whose sorts
 * changed, for the caller to notify after its commit.
 *
 * The one writer of an invite's fact: stage 1's insert, the model's answer
 * (`writeOutcomes`, which writes the model's fact then calls this) and a
 * newly read invite all go through it, under the sort rows' lock.
 */
export async function applyInvites(
  tx: DbTx,
  accountId: string,
  messageIds: readonly string[],
): Promise<string[]> {
  if (messageIds.length === 0) return [];
  const i = _mailInvites;
  const own = await tx
    .select({
      messageId: i.messageId,
      senderDomain: i.senderDomain,
      uid: i.uid,
    })
    .from(i)
    .where(
      and(eq(i.accountId, accountId), inArray(i.messageId, [...messageIds])),
    );
  if (own.length === 0) return [];
  // An event is its UID from one sender's domain.
  const events = new Map<string, { domain: string; uid: string }>();
  for (const r of own)
    if (r.uid !== null)
      events.set(`${r.senderDomain}\n${r.uid}`, {
        domain: r.senderDomain,
        uid: r.uid,
      });
  // One writer per event at a time, in a fixed order: two jobs storing two
  // revisions of one event at once would each miss the other's uncommitted
  // row, and both keep the fact.
  for (const key of [...events.keys()].sort())
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtextextended(${`mail-invite\n${accountId}\n${key}`}, 0))`,
    );
  const lone = own.filter((r) => r.uid === null).map((r) => r.messageId);
  const rows = await tx
    .select()
    .from(i)
    .where(
      and(
        eq(i.accountId, accountId),
        or(
          ...[...events.values()].map((e) =>
            and(eq(i.senderDomain, e.domain), eq(i.uid, e.uid)),
          ),
          ...(lone.length > 0 ? [inArray(i.messageId, lone)] : []),
        ),
      ),
    );
  const facts = inviteFacts(
    rows.map((r) => ({
      messageId: r.messageId,
      senderDomain: r.senderDomain,
      uid: r.uid,
      sequence: r.sequence,
      cancelled: r.cancelled,
      // Only an event is written there (`readInvites`).
      fact: r.fact as MailInviteFact | null,
      sentAt: r.sentAt,
    })),
  );
  const s = _mailMessageSorts;
  const sorts = await tx
    .select({
      messageId: s.messageId,
      threadId: s.threadId,
      fact: s.fact,
      factBy: s.factBy,
    })
    .from(s)
    .where(
      and(eq(s.accountId, accountId), inArray(s.messageId, [...facts.keys()])),
    )
    // Locks in one order, so two writers never wait on each other's rows.
    .orderBy(asc(s.messageId))
    .for("update");
  const threads = new Set<string>();
  for (const row of sorts) {
    const invite = facts.get(row.messageId) ?? null;
    const next = invite === null ? null : mergeInviteFact(row.fact, invite);
    if (row.factBy === "invite" && factKey(next) === factKey(row.fact))
      continue;
    await tx
      .update(s)
      .set({ fact: next, kind: next?.kind ?? null, factBy: "invite" })
      .where(and(eq(s.accountId, accountId), eq(s.messageId, row.messageId)));
    threads.add(row.threadId);
  }
  return [...threads];
}

/**
 * The invites of messages gone from the mailbox go with their sorts, and the
 * rest of each one's event is weighed again (a deleted update no longer
 * outranks the invite it revised). Answers the threads whose sorts changed.
 */
export async function dropInvites(
  tx: DbTx,
  accountId: string,
  messageIds: readonly string[],
): Promise<string[]> {
  if (messageIds.length === 0) return [];
  const i = _mailInvites;
  const gone = await tx
    .delete(i)
    .where(
      and(eq(i.accountId, accountId), inArray(i.messageId, [...messageIds])),
    )
    .returning({ senderDomain: i.senderDomain, uid: i.uid });
  const rest = await tx
    .select({ messageId: i.messageId })
    .from(i)
    .where(
      and(
        eq(i.accountId, accountId),
        or(
          ...gone.flatMap((g) =>
            g.uid === null
              ? []
              : [and(eq(i.senderDomain, g.senderDomain), eq(i.uid, g.uid))],
          ),
        ),
      ),
    );
  return applyInvites(
    tx,
    accountId,
    rest.map((r) => r.messageId),
  );
}
