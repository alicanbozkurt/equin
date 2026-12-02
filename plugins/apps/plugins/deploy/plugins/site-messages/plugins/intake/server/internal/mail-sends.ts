import { and, count, desc, eq, gte, min } from "drizzle-orm";
import type { ResendEmail } from "@plugins/integrations/plugins/resend/server";
import {
  MAIL_CHECK_ASK_COOLDOWN_MS,
  MAIL_CHECKS_PER_DAY_MAX,
  MAIL_CHECK_PENDING_MAX_MS,
  MAIL_SEND_TAG,
  type MailCheckAskAnswer,
  canarySubject,
  siteMailSendIdKind,
  type SiteMailSendId,
  type SiteMessageId,
} from "../../core";
import type { SiteMessagesDb } from "./db";
import { NOTIFY_FROM, sendOrRecord, type SendDeps } from "./notify-send";
import { siteMailSends } from "./tables";

// Every email the site sends to its own address goes through here: a row in
// `site_mail_sends` written `pending` BEFORE the send, its id sent to Resend
// as the `equin_send` tag (so the webhook can name the row even before the
// send's answer is stored), then settled `sent` / `failed`.

type SendPatch = Partial<typeof siteMailSends.$inferInsert>;

/** The Resend tags of one send: its row's id. */
export function mailSendTags(
  id: SiteMailSendId,
): NonNullable<ResendEmail["tags"]> {
  return [{ name: MAIL_SEND_TAG, value: id }];
}

function settleSend(
  dbx: SiteMessagesDb,
  id: SiteMailSendId,
  patch: SendPatch,
): Promise<unknown> {
  return dbx.update(siteMailSends).set(patch).where(eq(siteMailSends.id, id));
}

/**
 * The `pending` send row of a message's notification: the one an earlier
 * attempt of the same job left (so a retry keeps one row, its tag unchanged),
 * else a new one.
 */
export async function pendingNotifySend(
  dbx: SiteMessagesDb,
  messageId: SiteMessageId,
  now: Date,
): Promise<SiteMailSendId> {
  const [open] = await dbx
    .select({ id: siteMailSends.id })
    .from(siteMailSends)
    .where(
      and(
        eq(siteMailSends.purpose, "notify"),
        eq(siteMailSends.messageId, messageId),
        eq(siteMailSends.sendState, "pending"),
      ),
    )
    .limit(1);
  if (open) return open.id;
  const id = siteMailSendIdKind.mint();
  await dbx.insert(siteMailSends).values({
    id,
    purpose: "notify",
    messageId,
    createdAt: now,
    sendState: "pending",
  });
  return id;
}

/**
 * Send `email` tagged with send row `id`, through {@link sendOrRecord}: a
 * failure is recorded on the row (and through `alsoRecordError`, for the
 * caller's own record) and thrown, so the job retries; the last attempt
 * records `failed`. Success stamps `sent`, Resend's id and when. Answers
 * Resend's id.
 */
export async function sendTagged(
  dbx: SiteMessagesDb,
  id: SiteMailSendId,
  apiKey: string,
  email: ResendEmail,
  deps: SendDeps,
  alsoRecordError?: (error: string, final: boolean) => Promise<unknown>,
): Promise<string> {
  const emailId = await sendOrRecord(
    apiKey,
    { ...email, tags: [...(email.tags ?? []), ...mailSendTags(id)] },
    deps,
    async (error, final) => {
      await settleSend(dbx, id, {
        sendError: error,
        ...(final ? { sendState: "failed" as const } : {}),
      });
      if (alsoRecordError) await alsoRecordError(error, final);
    },
  );
  await settleSend(dbx, id, {
    sendState: "sent",
    sendError: null,
    sentAt: deps.now,
    emailId,
  });
  return emailId;
}

/** What one mail-check run did — for the job's log and the tests. */
export type MailCheckOutcome =
  | { kind: "sent"; id: SiteMailSendId; emailId: string }
  | { kind: "not-configured"; id: SiteMailSendId };

export interface MailCheckDeps extends SendDeps {
  /** The site's own published address: where the check goes, and replies. */
  to: string;
}

/** The mail check's email: marked by its subject, saying what it is. */
export function mailCheckEmail(id: SiteMailSendId, to: string): ResendEmail {
  return {
    from: NOTIFY_FROM,
    to,
    replyTo: to,
    subject: canarySubject(id),
    text: [
      "This is an automatic check that email sent to this address arrives.",
      "",
      "Your site sends one every few hours, the same way it sends you the messages visitors write through its contact form. It is safe to ignore: equin files it away once it has seen it arrive, and tells you when one does not.",
    ].join("\n"),
  };
}

/**
 * One mail check: a marked email from the site to its own address, through
 * the notification's send path, recorded as a `canary` send. Not counted in
 * the notification's daily cap (that counts `site_messages` alone).
 *
 * - No approved key → a `not-configured` row, nothing thrown.
 * - A retry of the same job run reuses the check still `pending` (one row,
 *   one tag), so a failed attempt never leaves a check that was never sent.
 * - A failed send is recorded and thrown, so the job retries; the last
 *   attempt records `failed`.
 */
export async function checkSiteMail(
  dbx: SiteMessagesDb,
  deps: MailCheckDeps,
): Promise<MailCheckOutcome> {
  if (deps.apiKey.kind === "unset") {
    const id = siteMailSendIdKind.mint();
    await dbx.insert(siteMailSends).values({
      id,
      purpose: "canary",
      createdAt: deps.now,
      sendState: "not-configured",
    });
    return { kind: "not-configured", id };
  }
  const pendingCanary = and(
    eq(siteMailSends.purpose, "canary"),
    eq(siteMailSends.sendState, "pending"),
  );
  // A run's first attempt starts its own check: a pending one left by an
  // earlier run (its process died mid-send) is skipped, never resent under
  // its old time — the computer would read it as a check hours late.
  if (deps.attempt === 1) {
    await dbx
      .update(siteMailSends)
      .set({
        sendState: "skipped",
        sendError: "its run ended before the send settled",
      })
      .where(pendingCanary);
  }
  const [open] = await dbx
    .select({ id: siteMailSends.id })
    .from(siteMailSends)
    .where(pendingCanary)
    .orderBy(desc(siteMailSends.createdAt))
    .limit(1);
  const id = open?.id ?? siteMailSendIdKind.mint();
  if (!open) {
    await dbx.insert(siteMailSends).values({
      id,
      purpose: "canary",
      createdAt: deps.now,
      sendState: "pending",
    });
  }
  const emailId = await sendTagged(
    dbx,
    id,
    deps.apiKey.value,
    mailCheckEmail(id, deps.to),
    deps,
  );
  return { kind: "sent", id, emailId };
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Whether a mail check asked for now may go out, from the checks already in
 * `site_mail_sends`: never beside one being sent (a `pending` one under
 * {@link MAIL_CHECK_PENDING_MAX_MS} old), never within the cooldown
 * of the newest, never past the daily cap. `started` only answers that it
 * may — the caller enqueues the job. A race of two asks enqueues twice into
 * the singleton job's one pending row: one check.
 */
export async function mailCheckAskDecision(
  dbx: SiteMessagesDb,
  now: Date,
): Promise<MailCheckAskAnswer> {
  const canary = eq(siteMailSends.purpose, "canary");
  const [newest] = await dbx
    .select({
      createdAt: siteMailSends.createdAt,
      sendState: siteMailSends.sendState,
    })
    .from(siteMailSends)
    .where(canary)
    .orderBy(desc(siteMailSends.createdAt))
    .limit(1);
  if (newest !== undefined) {
    if (
      newest.sendState === "pending" &&
      now.getTime() - newest.createdAt.getTime() < MAIL_CHECK_PENDING_MAX_MS
    )
      return { kind: "in-flight", since: newest.createdAt.toISOString() };
    const until = newest.createdAt.getTime() + MAIL_CHECK_ASK_COOLDOWN_MS;
    if (until > now.getTime())
      return { kind: "cooldown", until: new Date(until).toISOString() };
  }
  const [day] = await dbx
    .select({ n: count(), oldest: min(siteMailSends.createdAt) })
    .from(siteMailSends)
    .where(
      and(
        canary,
        gte(siteMailSends.createdAt, new Date(now.getTime() - DAY_MS)),
      ),
    );
  if (day !== undefined && day.n >= MAIL_CHECKS_PER_DAY_MAX && day.oldest) {
    return {
      kind: "daily-cap",
      until: new Date(day.oldest.getTime() + DAY_MS).toISOString(),
    };
  }
  return { kind: "started", at: now.toISOString() };
}
