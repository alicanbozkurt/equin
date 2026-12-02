import { defineServerContribution } from "@plugins/framework/plugins/server-core/core";

/** How a host makes RFC 8058's one-click POST: the answer's status. */
export type MailOneClickTransport = {
  id: string;
  /** POSTs `List-Unsubscribe=One-Click` to `url` (SSRF-guarded, no cookies): the answer's status. */
  post: (url: string) => Promise<number>;
};

/**
 * Where a one-click unsubscribe can be sent from: the computer contributes
 * its safe-fetch POST (`unsubscribe/machine`). A host with none — a browser
 * host, the website's demo — never reaches a sender's server: a one-click
 * request is refused there, and an unsubscribe mail still goes through the
 * account's own provider (the demo's stores it in Sent, delivered nowhere).
 */
export const MailUnsubscribe = {
  OneClick: defineServerContribution<MailOneClickTransport>(
    "mail.unsubscribe-one-click",
    { docLabel: (t) => t.id },
  ),
};

/** This host's one-click transport, read per use; null: it has none. */
export function oneClickTransport(): MailOneClickTransport | null {
  return MailUnsubscribe.OneClick.getContributions()[0] ?? null;
}
