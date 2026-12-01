import { db } from "@plugins/database/server";
import { defineMailRowDeriver } from "@plugins/apps/plugins/mail/plugins/cache/server";
import {
  roleMailboxId,
  type ThreadSummary,
} from "@plugins/apps/plugins/mail/plugins/provider/core";
import { canarySendIdOfSubject } from "@plugins/apps/plugins/deploy/plugins/site-messages/plugins/intake/core";
import { CONTACT_EMAIL } from "@plugins/apps/plugins/website/plugins/shell/core";
import { siteMailTidyCanaryJob } from "./jobs";
import { recordArrival } from "./store";

const SPAM = roleMailboxId("spam");
const INBOX = roleMailboxId("inbox");

/** The site's own domain: a mail check is sent from an address on it. */
const SITE_DOMAIN = `@${CONTACT_EMAIL.slice(CONTACT_EMAIL.indexOf("@") + 1).toLowerCase()}`;

/** One mail check seen arriving: which send, where it landed, its thread. */
export interface SeenCanary {
  sendId: string;
  mailbox: "inbox" | "spam";
  threadId: string;
}

/**
 * The mail checks among the summaries the change sync just read: a thread
 * whose subject is a mail check's, holding a message seen for the first time
 * (`arrived`) from an address on the site's domain. Where it landed is its
 * mailboxes: Spam, else the Inbox. Any other mailbox (a filter's label that
 * skipped the Inbox) still counts as the Inbox — it arrived, unfiled as spam.
 */
export function seenCanaries(
  summaries: readonly ThreadSummary[],
  arrived: ReadonlySet<string>,
): SeenCanary[] {
  const seen: SeenCanary[] = [];
  for (const s of summaries) {
    const sendId = canarySendIdOfSubject(s.subject);
    if (sendId === null) continue;
    const fresh = s.messages.find(
      (m) =>
        arrived.has(m.id) &&
        m.from !== null &&
        m.from.address.toLowerCase().endsWith(SITE_DOMAIN),
    );
    if (fresh === undefined) continue;
    seen.push({
      sendId,
      mailbox: fresh.mailboxes.includes(SPAM) ? "spam" : "inbox",
      threadId: s.id,
    });
  }
  return seen;
}

/**
 * The Mail cache's row deriver that sees the site's mail checks arrive: in
 * the sync step that first reads them (Gmail's push, the fallback tick),
 * each is recorded with where it landed, and one in the Inbox is filed away
 * (`site-mail-flow.tidy-canary`). Answers no derived column.
 */
export const canaryArrivalDeriver = defineMailRowDeriver({
  id: "site-mail-flow.canary-arrivals",
  label: "Site mail checks",
  reads: {
    tables: [],
    reason: "answers no column: it only records mail checks as they arrive",
  },
  async summarized(_accountId, summaries, { arrived }) {
    if (arrived.size === 0) return;
    for (const c of seenCanaries(summaries, arrived)) {
      const fresh = await recordArrival(db, { ...c, seenAt: new Date() });
      const inInbox = summaries.some(
        (s) => s.id === c.threadId && s.mailboxes.includes(INBOX),
      );
      if (fresh && c.mailbox === "inbox" && inInbox) {
        await siteMailTidyCanaryJob.enqueue({ threadId: c.threadId });
      }
    }
  },
  rows: async () => new Map(),
});
