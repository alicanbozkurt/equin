import { sql } from "drizzle-orm";
import {
  index,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { parsedText } from "@plugins/database/plugins/sql-column/server";
import { idColumn } from "@plugins/ids/server";
import { VisitorSpamReasonSchema } from "@plugins/apps/plugins/deploy/plugins/visitor-guard/core";
import {
  SubscribeSourceSchema,
  SubscriberVerdictSchema,
  siteSubscriberIdKind,
} from "../../core";

/**
 * One address a visitor asked the site's updates for — spam included, so a
 * bot's attempts are visible. Spam rows go after
 * `SUBSCRIBER_SPAM_RETENTION_DAYS` (`retention.ts`); accepted ones are kept.
 * At most one accepted row per address (the partial unique index): a second
 * signup changes nothing, or re-subscribes an address that left.
 *
 * Mirrored to the deploy app (`mirror.ts`) without `ip_hash` and
 * `unsubscribe_token`, which never leave the box. The intake always writes an
 * `ip_hash`; it is nullable only because a mirror set's omitted column must
 * be (table-mirror/source).
 */
export const siteSubscribers = pgTable(
  "site_subscribers",
  {
    id: idColumn(siteSubscriberIdKind),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
    /** Trimmed and lower-cased. */
    email: text("email").notNull(),
    // Where it came from.
    source: parsedText("source", SubscribeSourceSchema).notNull(),
    host: text("host").notNull(),
    page: text("page").notNull(),
    /** visitor-guard's `ipHash`; read only by the rate limiter. */
    ipHash: text("ip_hash"),
    // What the intake decided.
    verdict: parsedText("verdict", SubscriberVerdictSchema).notNull(),
    /** Set exactly when `verdict` is `spam`. */
    spamReason: parsedText("spam_reason", VisitorSpamReasonSchema),
    /**
     * 32 random bytes, hex: the secret of the address's unsubscribe link
     * (phase 2's broadcasts). Always written; never mirrored. Nullable only
     * because a mirror set's omitted column must be.
     */
    unsubscribeToken: text("unsubscribe_token"),
    /** When the address left the list; null while subscribed. */
    unsubscribedAt: timestamp("unsubscribed_at", { withTimezone: true }),
  },
  (t) => [
    uniqueIndex("site_subscribers_email_accepted_idx")
      .on(t.email)
      .where(sql`verdict = 'accepted'`),
    index("site_subscribers_ip_hash_created_at_idx").on(t.ipHash, t.createdAt),
    index("site_subscribers_created_at_idx").on(t.createdAt),
  ],
);
