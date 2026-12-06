/**
 * Who a message went to, and where its replies go, as the open message's
 * header says it — pure, so the header and its tests read one answer.
 */

import { shortName } from "@plugins/apps/plugins/mail/plugins/shell/core";
import {
  isMe,
  orgDomain,
} from "@plugins/apps/plugins/mail/plugins/provider/core";

type Person = { name: string | null; address: string };

/** How many recipients the phrase names before it counts the rest ("+4"). */
const NAMED_MAX = 3;

function names(people: readonly Person[], me: string | null): string[] {
  return people.map((p) => (isMe(p, me) ? "me" : shortName(p)));
}

function capped(people: readonly Person[], me: string | null): string {
  const shown = names(people.slice(0, NAMED_MAX), me);
  const rest = people.length - NAMED_MAX;
  return rest > 0 ? `${shown.join(", ")} +${rest}` : shown.join(", ");
}

/**
 * To whom, in one short phrase: `to me, Tom, Sam +6` — the account first,
 * the others by first name, the rest a count; `to Sam · cc me` when the
 * account was only copied. A message that names no recipient (an
 * undisclosed list) says so. Never `bcc me`: a message the account got
 * without being named may have reached it through an alias or a list, and
 * the header cannot tell which.
 */
export function toWhom(
  m: { to: readonly Person[]; cc: readonly Person[] },
  me: string | null,
): string {
  const ccMe = m.cc.some((p) => isMe(p, me));
  if (ccMe && !m.to.some((p) => isMe(p, me))) {
    return m.to.length === 0 ? "cc me" : `to ${capped(m.to, me)} · cc me`;
  }
  const all = [...m.to, ...m.cc];
  if (all.length === 0) return "no recipients listed";
  // The account first: what the reader looks for is whether it was them.
  const ordered = [
    ...all.filter((p) => isMe(p, me)),
    ...all.filter((p) => !isMe(p, me)),
  ];
  return `to ${capped(ordered, me)}`;
}

/** Whether `domain` is the organisation `address` belongs to (the same domain, or a sub- or parent domain of it). */
function sameOrg(domain: string, address: string): boolean {
  return orgDomain(domain) === orgDomain(address);
}

/**
 * Who sent a message for its From, as Gmail's "via" says it: a sending
 * service (`sendibt3.com` for Axeon Prime's mail), a list host
 * (`googlegroups.com`). Read from the DKIM signatures first — any one of the
 * From's own organisation means the From's domain sent it, so no "via";
 * else the first signer. With no signature known, the `Sender` header's
 * domain when it is another organisation. Null: the From sent it itself, or
 * nothing says otherwise.
 *
 * `sender` is the `Sender` header when it says the same (another
 * organisation than the From's), for the panel's "Sent by" row; `onBehalfOf`
 * the From's organisation.
 */
export function sentVia(m: {
  from: Person | null;
  sender: Person | null;
  signedBy: readonly string[];
}): { domain: string; sender: Person | null; onBehalfOf: string } | null {
  if (m.from === null) return null;
  const from = m.from.address;
  const sender =
    m.sender !== null && !sameOrg(m.sender.address, from) ? m.sender : null;
  let domain: string | null;
  if (m.signedBy.length > 0) {
    domain = m.signedBy.some((d) => sameOrg(d, from)) ? null : m.signedBy[0]!;
  } else {
    domain =
      sender === null
        ? null
        : sender.address
            .slice(sender.address.lastIndexOf("@") + 1)
            .toLowerCase();
  }
  if (domain === null) return null;
  return {
    domain,
    sender: sender !== null && sameOrg(sender.address, domain) ? sender : null,
    onBehalfOf: orgDomain(from),
  };
}
