import { z } from "zod";
import {
  boolean,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
} from "drizzle-orm/pg-core";
import { parsedText } from "@plugins/database/plugins/sql-column/server";
import {
  derivedUpdatedAt,
  deriveUpdatedAt,
} from "@plugins/database/plugins/derived-updated-at/server";

// Mail v2 sorting's tables (design §6). USER DATA, unlike the Mail cache:
// kept in backups and worktree forks, because a sort is paid for once
// (stage 2 spends a full read and a model call on it). Keyed by the
// provider's account id (`mail_accounts.id`) with no foreign key: the cache's
// account row is a cache (dropped and re-made, left out of forks), and these
// must outlive it. One row per received message sorted: ~24 a day on the
// audited account, never backfilled.

/** One received message's sort. */
export const _mailMessageSorts = pgTable(
  "mail_message_sorts",
  {
    accountId: text("account_id").notNull(),
    messageId: text("message_id").notNull(),
    threadId: text("thread_id").notNull(),
    state: parsedText("state", z.enum(["sorting", "sorted"])).notNull(),
    /** The built-in bundle (a candidate while `sorting`); null: none yet. */
    bundle: text("bundle"),
    /** Needs you; null while `sorting`. */
    needs: boolean("needs"),
    by: parsedText("by", z.enum(["rule", "memo"])),
    /** The rule that decided: `user`, or a built-in rule's id. */
    rule: text("rule"),
    /** The sender key the sort was made under (`list:<id>` / `from:<address>`). */
    senderKey: text("sender_key"),
    sortedAt: timestamp("sorted_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.accountId, t.messageId] }),
    index("mail_message_sorts_thread_idx").on(t.accountId, t.threadId),
  ],
);

/** What earlier sorts of a sender taught (written by stage 2; read by stage 1). */
export const _mailSenderMemo = deriveUpdatedAt(
  pgTable(
    "mail_sender_memo",
    {
      accountId: text("account_id").notNull(),
      senderKey: text("sender_key").notNull(),
      bundle: text("bundle"),
      agreeCount: integer("agree_count").notNull().default(0),
      everNeeds: boolean("ever_needs").notNull().default(false),
      everFact: boolean("ever_fact").notNull().default(false),
      updatedAt: derivedUpdatedAt(),
    },
    (t) => [primaryKey({ columns: [t.accountId, t.senderKey] })],
  ),
  {
    touchedBy: {
      accountId: false,
      senderKey: false,
      bundle: true,
      agreeCount: true,
      everNeeds: true,
      everFact: true,
    },
  },
);

/** The user's "Always for this sender" rules (written by the reader's sorted chip, a later step). */
export const _mailSenderRules = pgTable(
  "mail_sender_rules",
  {
    accountId: text("account_id").notNull(),
    senderKey: text("sender_key").notNull(),
    bundle: text("bundle").notNull(),
    needs: boolean("needs").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => [primaryKey({ columns: [t.accountId, t.senderKey] })],
);
