import { defineServerContribution } from "@plugins/framework/plugins/server-core/core";
import type { ThreadSummary } from "@plugins/apps/plugins/mail/plugins/provider/core";
import type { PgTable } from "drizzle-orm/pg-core";
import type { Filter } from "@plugins/network/plugins/live/plugins/filter/core";
import type { MailDerivedRow } from "../../core";

// Row derivers: what the cache shows of a thread beyond its summary and its
// enrichments, answered from another plugin's own tables — Mail v2 sorting's
// per-message sorts (design: research/2026-12-01-apps-mail-v2-sorting-bundles.md).
// Not an enricher: a deriver reads no content; it hears every summary the
// cache writes (where new message ids first appear) and answers the derived
// columns (`MailDerivedRow`) of the rows a window shows. A filter on those
// columns is the window's local residual (engine: `splitWhere`).

/**
 * How a summary reached the cache: `sync` — the change sync read it because
 * it moved at the provider (the one place mail is learned as it ARRIVES);
 * `read` — any other read (a fill or re-list placing old mail — a catch-up
 * re-list included, so mail landing while a query is unverified is never
 * "arrived" — a thread opened, a re-read of a stale summary).
 */
export type MailLearnedBy = "sync" | "read";

/**
 * A row deriver.
 *
 * - `summarized(accountId, summaries)` — every summary just read from the
 *   provider, as the cache stores it, awaited in the same step (before the
 *   window it fills is answered, or the sync step that read it notifies).
 *   The one place new message ids appear (a fill's or a re-list's listing, a
 *   sync step's changed threads, a thread opened). Sorting's stage 1 runs
 *   here. Thrown: the step fails (a fill is refused, a sync step reported).
 *   `arrived`: the message ids the change sync sees for the first time
 *   (none the cache's stored summary of the thread held; empty for any other
 *   read) — a deriver may hold that new mail back from every window while it
 *   works on it (`MailDerivedRow.held`). Answers `{ othersMoved: true }`
 *   when what it wrote moved the columns of threads OTHER than these
 *   (unsubscribe's counts are per sender): the cache then re-reads every
 *   open window, since its notify of the written threads reaches only the
 *   windows that can hold them (`mailCache.touched`).
 * - `rows(accountId, summaries)` — the derived columns of these threads, by
 *   thread id. A thread it leaves out reads null in every column.
 */
export type MailRowDeriver = {
  id: string;
  label: string;
  /**
   * The Postgres tables `rows` (and `summarized`) read, and why its own
   * notify covers them: they run inside `mail.threads`' loader, so the
   * cache declares them as its reads (`mailCacheReads`), never naming a
   * deriver. Required: undeclared, every window read was a route-drift crash
   * (Mail sorting's tables, 2026-12-01).
   */
  reads: { tables: readonly PgTable[]; reason: string };
  summarized?: (
    accountId: string,
    summaries: readonly ThreadSummary[],
    ctx: { arrived: ReadonlySet<string> },
  ) => Promise<void | { othersMoved: boolean }>;
  rows: (
    accountId: string,
    summaries: readonly ThreadSummary[],
  ) => Promise<ReadonlyMap<string, Partial<MailDerivedRow>>>;
  /**
   * Every thread that can pass `residual` (a window's filter over the
   * derived columns), when this deriver can say: its columns hold a value
   * only for threads its own tables name (sorting's `bundle = money` only
   * for threads with a sort in Money). `null`: any thread may pass. The
   * cache then fills a residual window from the provider only while such a
   * thread may still lie below its base query's coverage — never "until the
   * limit passes", which paged most of a 3,397-thread Inbox for a bundle of
   * two (Mail v2 design §3, "Built (task 1)").
   */
  candidates?: (
    accountId: string,
    residual: Filter,
  ) => Promise<readonly string[] | null>;
};

export function defineMailRowDeriver(d: MailRowDeriver): MailRowDeriver {
  return d;
}

/**
 * The Inbox's fold rule: which bundle a thread folds under there (`fold`),
 * from its derived columns as every deriver answered them — null when it
 * keeps a row of its own. One function, not a deriver: the columns it reads
 * come from several (sorting's bundle and needs-you, pins' locked and
 * pinned), so it runs after all of them (`derivedOf`).
 */
export type MailFoldRule = {
  id: string;
  label: string;
  foldOf: (
    row: Omit<MailDerivedRow, "fold" | "foldHead" | "foldSummary">,
  ) => string | null;
};

export function defineMailFoldRule(r: MailFoldRule): MailFoldRule {
  return r;
}

/**
 * The open set of row derivers: a plugin contributes
 * `MailRowDerivers.Deriver(deriver)`; the cache calls every registered one.
 * Two answering the same column of one thread throws: one owner per column.
 * `MailRowDerivers.Fold(rule)`: the one fold rule (Mail sorting's); a second
 * throws at the first read.
 */
export const MailRowDerivers = {
  Deriver: defineServerContribution<MailRowDeriver>("mail.row-deriver", {
    docLabel: (d) => d.label,
  }),
  Fold: defineServerContribution<MailFoldRule>("mail.fold-rule", {
    docLabel: (r) => r.label,
  }),
};
