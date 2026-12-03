import { serveValue } from "@plugins/network/plugins/live/server";
import {
  mailCache,
  mailCacheReads,
  onMailThreadsChanged,
} from "@plugins/apps/plugins/mail/plugins/cache/server";
import { MAIL_PENDING_WHERE, mailPendingCount } from "../../core";

// `mail-sorting.pending-count`: the sidebar's count beside Pending, exact.
// A count of the candidates (234 threads with a message still sorting on
// main, 2026-12-03), not a window: the window it replaced stopped at 99 and
// the sidebar said "99".

export const mailPendingCountServed = serveValue(mailPendingCount, {
  source: "external",
  changes: "notified",
  // The cache's summaries and its derivers' tables — this plugin's sorts —
  // each moved only by a write the cache announces: a sync step, a triage
  // op, a sort's answer (`mailCache.derivedChanged`).
  reads: mailCacheReads,
  loader: () => mailCache.count(MAIL_PENDING_WHERE),
  throttleMs: 1000,
});

// Every thread change the cache announces can move the count; a notify with
// nobody subscribed re-reads nothing.
onMailThreadsChanged(() => mailPendingCountServed.notify());
