import { and, eq, gt, isNotNull, sql } from "drizzle-orm";
import {
  rateDecision,
  rateLookbackMs,
  type RateWindow,
} from "@plugins/apps/plugins/deploy/plugins/visitor-guard/core";
import {
  classifyVisitor,
  ipHash,
} from "@plugins/apps/plugins/deploy/plugins/visitor-guard/server";
import {
  siteSubscriberIdKind,
  type SubscribeBody,
  type SubscribeResponse,
} from "../../core";
import type { SiteSubscribersDb } from "./db";
import { siteSubscribers } from "./tables";

/** What the request itself says about the sender. Used in memory, never stored as-is. */
export interface IntakeContext {
  ip: string;
  userAgent: string;
  now: Date;
}

const MINUTE = 60_000;

/**
 * Per visitor (`ip_hash`): 3 signups in any 10 minutes, 10 in any day. Every
 * stored row counts, spam included; a signup for an address already on the
 * list stores nothing and so costs nothing.
 */
export const SUBSCRIBE_RATE_WINDOWS: readonly RateWindow[] = [
  { ms: 10 * MINUTE, max: 3 },
  { ms: 24 * 60 * MINUTE, max: 10 },
];
const RATE_LOOKBACK_MS = rateLookbackMs(SUBSCRIBE_RATE_WINDOWS);

function randomToken(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}

/**
 * Take one signup.
 *
 * Under the visitor's advisory lock (so a burst cannot race past the limit):
 * over the rate limit → `rate-limited`, nothing stored. Otherwise spam is
 * stored with its reason; an accepted address is added, or — already on the
 * list — left as is, or re-subscribed if it had left. Every one of these
 * answers `subscribed`, so the form never says whether an address was known.
 */
export async function recordSubscription(
  dbx: SiteSubscribersDb,
  body: SubscribeBody,
  ctx: IntakeContext,
): Promise<SubscribeResponse> {
  const hash = await ipHash(dbx, ctx.ip);
  return dbx.transaction(async (tx) => {
    // Transaction-scoped, so PgBouncer's transaction pooling keeps it sound.
    await tx.execute(
      sql`SELECT pg_advisory_xact_lock(hashtextextended(${`site-subscribers:${hash}`}, 0))`,
    );
    const prior = await tx
      .select({ createdAt: siteSubscribers.createdAt })
      .from(siteSubscribers)
      .where(
        and(
          eq(siteSubscribers.ipHash, hash),
          gt(
            siteSubscribers.createdAt,
            new Date(ctx.now.getTime() - RATE_LOOKBACK_MS),
          ),
        ),
      );
    const rate = rateDecision(
      prior.map((r) => r.createdAt),
      ctx.now,
      SUBSCRIBE_RATE_WINDOWS,
    );
    if (!rate.ok)
      return { kind: "rate-limited", retryAfterS: rate.retryAfterS };

    const verdict = classifyVisitor({
      honeypot: body.honeypot,
      elapsedMs: body.elapsedMs,
      userAgent: ctx.userAgent,
    });
    const row = {
      id: siteSubscriberIdKind.mint(),
      createdAt: ctx.now,
      email: body.email,
      source: body.source,
      host: body.host,
      page: body.page,
      ipHash: hash,
      unsubscribeToken: randomToken(),
      unsubscribedAt: null,
    };
    if (verdict.verdict === "spam") {
      await tx.insert(siteSubscribers).values({
        ...row,
        verdict: "spam",
        spamReason: verdict.reason,
      });
    } else {
      // The partial unique index holds one accepted row per address: a known
      // address keeps its row (and its token), re-subscribed if it had left.
      await tx
        .insert(siteSubscribers)
        .values({ ...row, verdict: "accepted", spamReason: null })
        .onConflictDoUpdate({
          target: siteSubscribers.email,
          targetWhere: sql`verdict = 'accepted'`,
          set: { unsubscribedAt: null },
          setWhere: isNotNull(siteSubscribers.unsubscribedAt),
        });
    }
    return { kind: "subscribed" };
  });
}
