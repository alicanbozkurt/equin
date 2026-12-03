import { getGmailToken } from "@plugins/integrations/plugins/gmail/server";
import type { ServerMailProvider } from "@plugins/apps/plugins/mail/plugins/provider/server";
import { GMAIL_PRIMARY_ACCOUNT, openGmail } from "./accounts";
import { compileGmailQuery } from "./compile-query";
import { GMAIL_LABEL_COLORS } from "./labels";
import { gmailListedAt } from "./listed-at";
import { gmailPush } from "./push/push";

export const gmailMailProvider: ServerMailProvider = {
  id: "gmail",
  label: "Gmail",
  // Gmail's API and the token central hands: no table of this database.
  reads: {
    tables: [],
    reason: "Gmail's API, reached over the network; its token from central",
  },
  capabilities: {
    mailboxModel: "labels",
    // history.list carries no label create / rename / delete.
    mailboxDefinitions: "relist",
    // Gmail lists and cuts by its receipt time (`listedAt`: read from the
    // message id). internalDate (the summary's date) runs ahead of it by at
    // most 1 m 53 s over 2,631 messages measured on main's cache
    // (2026-12-03; 6 past a minute, which the 60 s bound measured on 12
    // messages in 2026-11-26's scripts/q-probe.ts did not cover). Three
    // minutes keeps every cut and coverage claim safe for that, at a few
    // extra listed messages per page. Mail dated far BEHIND its receipt
    // (late delivery, up to 14 h) needs no slack: `listedAt` places it.
    listOrderSlackMs: 180_000,
    // Gmail refuses a label colour off its palette; `color: null` clears one.
    mailboxColors: { palette: GMAIL_LABEL_COLORS, clearable: true },
  },
  // Gmail push over Pub/Sub, once set up on this backend (push/push.ts).
  push: gmailPush,
  compileQuery: compileGmailQuery,
  listedAt: gmailListedAt,
  open: openGmail,
  connectedAccount: async () => {
    const t = await getGmailToken();
    if (!t.ok) {
      // Consent missing is the user's to fix; any other failure to get a
      // token (a refresh that could not reach Google) says nothing about the
      // account, only that it cannot be checked now.
      return t.needsConsent
        ? { kind: "not-connected", message: t.message }
        : { kind: "unreachable", message: t.message };
    }
    if (t.email === null) {
      // The cache keys its rows by the address (a different one is another
      // mailbox): a connection that cannot name it is a broken assumption.
      throw new Error(
        "mail: the Google connection has a Gmail token but no account address",
      );
    }
    return {
      kind: "connected",
      accountId: GMAIL_PRIMARY_ACCOUNT,
      address: t.email,
    };
  },
};
