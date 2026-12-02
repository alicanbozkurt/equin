import {
  boolean,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
} from "drizzle-orm/pg-core";
import { nullable } from "@plugins/fields/core";
import { jsonField } from "@plugins/fields/plugins/json/plugins/config/core";
import { defineEntity } from "@plugins/infra/plugins/entities/server";
import { parsedJson } from "@plugins/database/plugins/sql-column/server";
import { MailFactSchema } from "@plugins/apps/plugins/mail/plugins/sorting/core";
import { mailSortReviewsEntityRef, ResortStateSchema } from "../../core";

// The sorting check's tables (Mail v2 design §5, §6). USER DATA like the
// sorts: the user's answers cost their time, so they are kept in backups
// and forks. Keyed by the provider's account id with no foreign key (the
// cache's account row is a cache). One sample at a time per account.

/**
 * The sample, one row per message: the sort as it was drawn (a snapshot)
 * and the user's answer. `fact` is the fact judged (server-only: the replay
 * compares its own against it).
 */
const mailSortReviews = defineEntity(
  mailSortReviewsEntityRef,
  { fact: nullable(jsonField({ schema: MailFactSchema })) },
  { primaryKey: "id" },
);
export const _mailSortReviews = mailSortReviews.table;

/** The sample being drawn (or drawn): one per account. */
export const _mailSortCheckDraws = pgTable("mail_sort_check_draws", {
  accountId: text("account_id").primaryKey(),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull(),
  /** Inbox threads listed for the pool (null: the list is not read yet). */
  pool: integer("pool"),
  /** Every pool thread was read in full and queued. */
  poolReadAt: timestamp("pool_read_at", { withTimezone: true }),
  /** The sample was picked (its rows are in `mail_sort_reviews`). */
  pickedAt: timestamp("picked_at", { withTimezone: true }),
  /** Why the draw stopped (Mail could not read the Inbox). */
  error: text("error"),
  /** The latest re-sort of the sample (null: never re-sorted). */
  resort: parsedJson("resort", ResortStateSchema.nullable()),
});

/** The pool: the Inbox's newest threads, and the message of each the sample may take. */
export const _mailSortCheckPool = pgTable(
  "mail_sort_check_pool",
  {
    accountId: text("account_id").notNull(),
    threadId: text("thread_id").notNull(),
    /** Its newest received message (null: not read yet, or none is sortable). */
    messageId: text("message_id"),
    from: text("from"),
    subject: text("subject"),
    receivedAt: timestamp("received_at", { withTimezone: true }),
    readAt: timestamp("read_at", { withTimezone: true }),
    /** Gone, or no sortable message: not in the sample. */
    skipped: boolean("skipped").notNull().default(false),
  },
  (t) => [primaryKey({ columns: [t.accountId, t.threadId] })],
);
