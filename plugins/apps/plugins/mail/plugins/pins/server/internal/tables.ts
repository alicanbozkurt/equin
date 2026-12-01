import { pgTable, primaryKey, text, timestamp } from "drizzle-orm/pg-core";

// Mail pins. USER DATA, unlike the Mail cache: kept in backups and worktree
// forks (a pin is the user's own decision, which the provider cannot hold —
// Gmail has no pin). Keyed by the provider's account id (`mail_accounts.id`)
// with no foreign key: the cache's account row is a cache (dropped and
// re-made, left out of forks), and pins must outlive it. A few rows at most:
// a pin ends when its thread leaves the Inbox (`deriver.ts`).

/** One pinned thread. */
export const _mailPins = pgTable(
  "mail_pins",
  {
    accountId: text("account_id").notNull(),
    threadId: text("thread_id").notNull(),
    pinnedAt: timestamp("pinned_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => [primaryKey({ columns: [t.accountId, t.threadId] })],
);
