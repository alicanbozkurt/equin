import type { MessageFacts } from "@plugins/apps/plugins/mail/plugins/provider/core";
import type { MailBundleId } from "./bundles";

// Stage 1 of sorting (Mail v2 design §1): what decides a message's bundle
// with no model call. A built-in rule is DATA, contributed by a plugin
// (`MailSorting.Rule`, server) — rules are an open set.

/** The fact kinds a message may carry (the design's §4 `Fact` union; extracted by stage 2). */
export const MAIL_FACT_KINDS = [
  "code",
  "bill",
  "renewal",
  "deadline",
  "event",
  "booking",
  "offer",
  "delivery",
  "receipt",
  "pr",
  "alert",
] as const;
export type MailFactKind = (typeof MAIL_FACT_KINDS)[number];

/**
 * What a rule matches on. Every key given must match (and); within a key,
 * any value (or). A rule with no key matches nothing.
 *
 * - `fromDomain` — the sender's domain or any subdomain of it
 *   (`github.com` matches `notifications@github.com` and `x@mail.github.com`).
 * - `fromAddress` — the sender's address, exactly (case-insensitive).
 * - `listId` — the list's id (`List-Id: Name <id.example.com>` → `id.example.com`),
 *   or any list under it (`example.com` matches `id.example.com`).
 * - `has` — headers the message must carry.
 */
export type MailSortRuleMatch = {
  fromDomain?: readonly string[];
  fromAddress?: readonly string[];
  listId?: readonly string[];
  has?: readonly ("listUnsubscribe" | "listId" | "autoSubmitted")[];
};

/**
 * A built-in rule: matching mail goes to `bundle`. With `extract`, a fact of
 * that kind is expected (a code, a booking, a security alert), so the
 * message still goes through stage 2 (the full read and the model), which
 * decides whether it needs you; without, it is sorted at stage 1, needing
 * nothing — unless `relaysPeople`.
 */
export type MailSortRule = {
  id: string;
  match: MailSortRuleMatch;
  bundle: MailBundleId;
  extract?: MailFactKind;
  /**
   * The sender relays messages people wrote (LinkedIn's InMail and message
   * replies, a marketplace's buyer messages): the bundle is decided, but
   * whether it needs you is the model's (stage 2) — a person is never
   * hidden by a rule. Seen on the real account (2026-12-01): two intro
   * emails relayed through hit-reply@linkedin.com were sorted Social,
   * needing nothing, by the linkedin.com rule.
   */
  relaysPeople?: true;
};

/** The domain of an address, lower-cased (null: none). */
function domainOf(address: string): string | null {
  const at = address.lastIndexOf("@");
  return at === -1 ? null : address.slice(at + 1).toLowerCase();
}

/** `sub.example.com` is under `example.com` (and `example.com` under itself). */
function under(name: string, root: string): boolean {
  const r = root.toLowerCase();
  return name === r || name.endsWith(`.${r}`);
}

/**
 * A `List-Id` header's id: the part in angle brackets (RFC 2919), else the
 * whole value, lower-cased (null: no header, or nothing in it).
 */
export function listIdOf(header: string | null): string | null {
  if (header === null) return null;
  const m = /<([^>]+)>/.exec(header);
  const id = (m ? m[1]! : header).trim().toLowerCase();
  return id === "" ? null : id;
}

/**
 * Who a message is from, as sorting keys it (the sender memo, the user's
 * "Always for this sender" rule): its list (`list:<id>`) when it carries a
 * `List-Id` — one newsletter, whatever address it is sent from — else its
 * sender's address (`from:<address>`). Null: neither is known.
 */
export function senderKeyOf(
  m: Pick<MessageFacts, "from" | "list">,
): string | null {
  const list = listIdOf(m.list.listId);
  if (list !== null) return `list:${list}`;
  if (m.from === null) return null;
  return `from:${m.from.address.toLowerCase()}`;
}

/** Whether `rule` matches the message. */
export function ruleMatches(
  rule: MailSortRuleMatch,
  m: Pick<MessageFacts, "from" | "list">,
): boolean {
  const keys = Object.keys(rule).filter(
    (k) => (rule as Record<string, unknown>)[k] !== undefined,
  );
  if (keys.length === 0) return false;
  const address = m.from?.address.toLowerCase() ?? null;
  const domain = address === null ? null : domainOf(address);
  const list = listIdOf(m.list.listId);
  if (rule.fromDomain) {
    if (domain === null || !rule.fromDomain.some((d) => under(domain, d)))
      return false;
  }
  if (rule.fromAddress) {
    if (
      address === null ||
      !rule.fromAddress.some((a) => a.toLowerCase() === address)
    )
      return false;
  }
  if (rule.listId) {
    if (list === null || !rule.listId.some((l) => under(list, l))) return false;
  }
  if (rule.has) {
    for (const h of rule.has) {
      const v =
        h === "listUnsubscribe"
          ? m.list.unsubscribe
          : h === "listId"
            ? m.list.listId
            : m.list.autoSubmitted;
      if (v === null) return false;
    }
  }
  return true;
}

/**
 * How specific a matching rule is: an exact address beats a list, a list
 * beats a domain, a longer domain beats a shorter one, and a rule that also
 * asks for headers beats one that does not. Ties fall to the rule id, so
 * the choice never depends on registration order.
 */
function specificity(rule: MailSortRuleMatch): number {
  let s = 0;
  if (rule.fromAddress) s += 10_000;
  if (rule.listId) s += 1_000;
  if (rule.fromDomain)
    s += 100 + Math.min(...rule.fromDomain.map((d) => d.split(".").length));
  if (rule.has) s += rule.has.length;
  return s;
}

/** The most specific rule matching the message (null: none). */
export function matchRule(
  rules: readonly MailSortRule[],
  m: Pick<MessageFacts, "from" | "list">,
): MailSortRule | null {
  let best: MailSortRule | null = null;
  let bestScore = -1;
  for (const r of rules) {
    if (!ruleMatches(r.match, m)) continue;
    const score = specificity(r.match);
    if (
      score > bestScore ||
      (score === bestScore && best !== null && r.id < best.id)
    ) {
      best = r;
      bestScore = score;
    }
  }
  return best;
}
