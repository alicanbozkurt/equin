import {
  boolean,
  pgTable,
  primaryKey,
  text,
  timestamp,
} from "drizzle-orm/pg-core";

// Mail pins and locks. USER DATA, unlike the Mail cache: kept in backups and
// worktree forks (a mark is the user's own decision, which the provider
// cannot hold — Gmail has neither). Keyed by the provider's account id
// (`mail_accounts.id`) with no foreign key: the cache's account row is a
// cache (dropped and re-made, left out of forks), and marks must outlive it.
// A few rows at most: a mark ends when its thread leaves the Inbox
// (`deriver.ts`), and a row with neither mark is deleted.

/** One marked thread: locked (Done off), pinned (its own row), or both. */
export const _mailPins = pgTable(
  "mail_pins",
  {
    accountId: text("account_id").notNull(),
    threadId: text("thread_id").notNull(),
    pinnedAt: timestamp("pinned_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    // Default true: a row written before the two marks split was a pin that
    // kept its thread through a Done all — what a lock is now. Every write
    // names both columns.
    locked: boolean("locked").default(true).notNull(),
    pinned: boolean("pinned").default(false).notNull(),
  },
  (t) => [primaryKey({ columns: [t.accountId, t.threadId] })],
);
