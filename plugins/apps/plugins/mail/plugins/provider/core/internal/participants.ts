/**
 * Who an address is to the account and its organisation — pure, read by the
 * reader's header (where replies go) and by compose (who an answer goes to,
 * what is worth a warning before it is sent).
 */

type Person = { name: string | null; address: string };

/** Whether `p` is the account's own address (case-insensitive); never, while the account is not known. */
export function isMe(p: Person, me: string | null): boolean {
  return me !== null && p.address.toLowerCase() === me.toLowerCase();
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

/**
 * An address nobody reads: an automated sender's own (`no-reply@`,
 * `noreply+x@`, `do-not-reply@`, `mailer-daemon@`, `bounces@`). A reply to it
 * goes nowhere a person sees.
 */
export function isNoReplyAddress(address: string): boolean {
  const local = address.slice(0, address.lastIndexOf("@")).toLowerCase();
  return /^(no-?reply|do-?not-?reply|donotreply|mailer-daemon|bounces?)([+._-]|$)/.test(
    local,
  );
}
