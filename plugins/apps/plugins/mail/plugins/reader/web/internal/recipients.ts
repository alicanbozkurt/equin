/**
 * Who a message went to, and where its replies go, as the open message's
 * header says it — pure, so the header and its tests read one answer.
 */

import { shortName } from "@plugins/apps/plugins/mail/plugins/shell/core";

type Person = { name: string | null; address: string };

/** Whether `p` is the account's own address (case-insensitive); never, while the account is not known. */
export function isMe(p: Person, me: string | null): boolean {
  return me !== null && p.address.toLowerCase() === me.toLowerCase();
}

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

/** Second-level labels a country code registers names under (`example.co.uk`). */
const SHARED_SECOND_LEVELS = new Set([
  "ac",
  "co",
  "com",
  "edu",
  "gov",
  "net",
  "org",
]);

/**
 * The organisation an address's domain belongs to, approximated without a
 * public-suffix list: its last two labels, or three under a country code's
 * shared second level (`mail.example.co.uk` → `example.co.uk`). So
 * `reply.github.com` and `github.com` are one organisation.
 */
export function orgDomain(address: string): string {
  const labels = address
    .slice(address.lastIndexOf("@") + 1)
    .toLowerCase()
    .split(".");
  const n = labels.length;
  const shared =
    n >= 3 &&
    labels[n - 1]!.length === 2 &&
    SHARED_SECOND_LEVELS.has(labels[n - 2]!);
  return labels.slice(shared ? -3 : -2).join(".");
}

/**
 * Where replies go, when that is not the sender: the Reply-To addresses other
 * than the From one, and whether one of them is another organisation than
 * the sender's (how a fake bill collects its answers — a support desk on the
 * sender's own domain is not). Null when replies go to the sender.
 */
export function repliesGoElsewhere(m: {
  from: Person | null;
  replyTo: readonly Person[];
}): { to: readonly Person[]; otherOrg: boolean } | null {
  const from = m.from?.address.toLowerCase() ?? null;
  const to = m.replyTo.filter((p) => p.address.toLowerCase() !== from);
  if (to.length === 0) return null;
  const fromOrg = m.from === null ? null : orgDomain(m.from.address);
  return {
    to,
    otherOrg: to.some((p) => orgDomain(p.address) !== fromOrg),
  };
}
