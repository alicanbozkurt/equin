import type { EmailHopStatus } from "@plugins/apps/plugins/mail/plugins/health/core";
import {
  ASK_SHOW_UP_MS,
  CANARY_DEADLINE_MS,
  CANARY_STALE_MS,
  DELAYED_ALARM_MS,
  type Canary,
  type MailRouting,
  type MailSend,
  type SiteMailFlowState,
} from "./state";

/** The Email row's steps this plugin answers. */
export type SiteHopId = "site" | "resend" | "mx" | "routing" | "gmail";

/**
 * Whether the Mail app can look in the mailbox the mail checks land in:
 * `connected` (its address), not known yet, or unreadable now (why, in words).
 */
export type MailReach =
  | { kind: "pending" }
  | { kind: "connected"; address: string }
  | { kind: "unreadable"; why: string };

/** The site-side steps, the lead line, and when time alone next changes them. */
export interface SiteMailHops {
  hops: Record<SiteHopId, EmailHopStatus>;
  /** "sent 4:12 PM, seen 4:12 PM" — the newest mail check, or null. */
  lead: string | null;
  /** Epoch ms of the next verdict change with no new fact (a deadline), or null. */
  nextChangeAt: number | null;
  /**
   * A check asked for from here (Check again) is still running: waiting for
   * the site to send it, or for it to arrive. Its steps pend meanwhile.
   */
  checking: boolean;
}

type SiteState = Extract<SiteMailFlowState, { kind: "site" }>;

/**
 * Where the newest ask (Check again) stands:
 *
 * - `none` — never asked, or its check is settled: the facts speak.
 * - `awaiting` — asked; the site's check has not reached here yet.
 * - `running` — the asked check is here and not settled yet; `until` while
 *   it has not left the site (bounded like `awaiting`).
 * - `missed` — {@link ASK_SHOW_UP_MS} after the ask, the check never
 *   reached here (`never-came`: the box link down, the job not running), or
 *   reached here never sent (`not-sent`: its run died mid-send) — a check
 *   that can no longer settle never keeps the row checking.
 */
type Ask =
  | { kind: "none" }
  | { kind: "awaiting"; askedAt: string; until: number }
  | { kind: "running"; check: Canary; until: number | null }
  | { kind: "missed"; askedAt: string; why: "never-came" | "not-sent" };

function askOf(state: SiteState, now: number): Ask {
  const ask = state.ask;
  if (ask === null) return { kind: "none" };
  const until = at(ask.askedAt) + ASK_SHOW_UP_MS;
  const c = ask.check;
  if (c === null) {
    return now < until
      ? { kind: "awaiting", askedAt: ask.askedAt, until }
      : { kind: "missed", askedAt: ask.askedAt, why: "never-came" };
  }
  if (settled(c, now)) return { kind: "none" };
  if (c.sentAt !== null) return { kind: "running", check: c, until: null };
  return now < until
    ? { kind: "running", check: c, until }
    : { kind: "missed", askedAt: ask.askedAt, why: "not-sent" };
}

/**
 * The routing facts predate the ask and the check it enqueued may still
 * land: the MX and routing steps pend instead of showing the old read.
 */
function routingStale(state: SiteState, ask: Ask): boolean {
  if (ask.kind !== "awaiting" && ask.kind !== "running") return false;
  if (state.ask === null) return false;
  return (
    state.routing === null ||
    at(state.routing.checkedAt) < at(state.ask.askedAt) - 1000
  );
}

/** Formats an ISO instant for a step's line (the reader's clock). */
export type Clock = (iso: string) => string;

const ABSENT: EmailHopStatus = { level: "absent" };
const PROBLEM = new Set(["bounced", "complained", "suppressed", "failed"]);

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

function at(iso: string | null): number {
  return iso === null ? Number.NaN : Date.parse(iso);
}

/** A send that never reached the inbox: refused, unconfigured, or a delivery problem. */
function neverReached(s: MailSend): boolean {
  return (
    s.sendState === "failed" ||
    s.sendState === "not-configured" ||
    (s.delivery !== null && PROBLEM.has(s.delivery))
  );
}

/** A mail check whose fate is known: seen, never reached, or past its deadline undelayed. */
function settled(c: Canary, now: number): boolean {
  if (c.arrival !== null || neverReached(c)) return true;
  // Resend still retrying: in flight, whatever the clock says (the Resend
  // step carries the delay).
  if (c.delivery === "delayed") return false;
  return c.sentAt !== null && now >= at(c.sentAt) + CANARY_DEADLINE_MS;
}

function roundTrip(
  c: Canary & { arrival: NonNullable<Canary["arrival"]> },
): string {
  const ms = at(c.arrival.seenAt) - at(c.sentAt ?? c.createdAt);
  const s = Math.max(0, Math.round(ms / 1000));
  return s < 120 ? `${s} s` : `${Math.round(s / 60)} min`;
}

export function siteMailHops(
  state: SiteMailFlowState,
  mail: MailReach,
  now: number,
  clock: Clock,
): SiteMailHops {
  if (state.kind === "none") {
    return {
      hops: {
        site: ABSENT,
        resend: ABSENT,
        mx: ABSENT,
        routing: ABSENT,
        gmail: ABSENT,
      },
      lead: null,
      nextChangeAt: null,
      checking: false,
    };
  }
  const changes: number[] = [];
  const ask = askOf(state, now);
  if (ask.kind === "awaiting") changes.push(ask.until);
  if (ask.kind === "running" && ask.until !== null) changes.push(ask.until);
  const newest = state.canaries[0] ?? null;
  if (newest !== null) changes.push(at(lastTry(newest)) + CANARY_STALE_MS);
  for (const c of state.canaries) {
    if (!settled(c, now) && c.sentAt !== null && c.delivery !== "delayed")
      changes.push(at(c.sentAt) + CANARY_DEADLINE_MS);
  }
  const resend = resendHop(
    state.latestSend,
    state.contact,
    state.deliveryEvents,
    now,
    clock,
    changes,
  );
  const pendingRouting = routingStale(state, ask);
  const hops = {
    site: siteHop(state, ask, now, clock),
    resend: askedResend(state, ask, resend),
    mx: pendingRouting ? CHECKING : mxHop(state.routing, state.contact),
    routing: pendingRouting
      ? CHECKING
      : routingHop(state.routing, state.contact),
    gmail: askedGmail(ask, clock) ?? gmailHop(state, mail, now, clock),
  };
  const future = changes.filter((t) => Number.isFinite(t) && t > now);
  return {
    hops,
    lead:
      ask.kind === "awaiting"
        ? `checking again — asked ${clock(ask.askedAt)}`
        : newest === null
          ? "none sent yet"
          : leadOf(newest, clock),
    nextChangeAt: future.length === 0 ? null : Math.min(...future),
    checking: ask.kind === "awaiting" || ask.kind === "running",
  };
}

const CHECKING: EmailHopStatus = { level: "pending" };

/**
 * The Resend step while an asked check runs: pending until the site sent it
 * (awaiting, or its send not settled), and — with delivery events set up —
 * until Resend says what became of it, unless it already arrived.
 */
function askedResend(
  state: SiteState,
  ask: Ask,
  resend: EmailHopStatus,
): EmailHopStatus {
  if (ask.kind === "awaiting") return CHECKING;
  if (ask.kind !== "running") return resend;
  const c = ask.check;
  if (c.sendState === "pending") return CHECKING;
  if (
    state.latestSend?.id === c.id &&
    c.sendState === "sent" &&
    c.delivery === null &&
    c.arrival === null &&
    state.deliveryEvents
  )
    return CHECKING;
  return resend;
}

/**
 * The Gmail step while an asked check runs: "Checking again", never the
 * older check's verdict as if it were the answer. (A scheduled check in
 * flight keeps the last verdict: it was not asked for, and flipping the row
 * every 4 h would be noise.)
 */
function askedGmail(ask: Ask, clock: Clock): EmailHopStatus | null {
  switch (ask.kind) {
    case "awaiting":
      return {
        level: "pending",
        note: "Checking again — waiting for the site to send it",
      };
    case "running":
      return {
        level: "pending",
        note: `Checking again — sent ${clock(lastTry(ask.check))}`,
      };
    case "missed":
      // The older check's verdict is what the fix was meant to change: not
      // an answer. The site step says why there is none.
      return { level: "unknown", note: "Not checked again" };
    case "none":
      return null;
  }
}

/** When the site last tried a check: its send, else its row's creation. */
function lastTry(c: Canary): string {
  return c.sentAt ?? c.createdAt;
}

function leadOf(c: Canary, clock: Clock): string {
  const sent = c.sentAt ?? c.createdAt;
  if (c.sendState === "not-configured")
    return `last tried ${clock(c.createdAt)}, no Resend key`;
  if (c.sendState === "failed")
    return `last tried ${clock(c.createdAt)}, refused by Resend`;
  return c.arrival === null
    ? `sent ${clock(sent)}, not seen yet`
    : `sent ${clock(sent)}, seen ${clock(c.arrival.seenAt)}`;
}

function siteHop(
  state: SiteState,
  ask: Ask,
  now: number,
  clock: Clock,
): EmailHopStatus {
  const role = "notifies";
  if (ask.kind === "awaiting") return CHECKING;
  const n = state.notify;
  if (n.problems > 0) {
    const what = plural(
      n.problems,
      "visitor message not notified",
      "visitor messages not notified",
    );
    return {
      level: "attention",
      role,
      note: what,
      impact:
        n.problemsSince === null
          ? what
          : `${what} · since ${clock(n.problemsSince)}`,
    };
  }
  if (n.delayed > 0) {
    const what = plural(
      n.delayed,
      "visitor notification waiting",
      "visitor notifications waiting",
    );
    return {
      level: "attention",
      role,
      note: what,
      impact:
        n.delayedSince === null
          ? what
          : `${what} since ${clock(n.delayedSince)}`,
    };
  }
  if (ask.kind === "missed") {
    return {
      level: "attention",
      role,
      note: missedLine(ask, clock),
      summary: missedLine(ask, clock),
    };
  }
  const newest = state.canaries[0];
  if (newest === undefined) {
    return {
      level: "info",
      role,
      note: "No mail check yet — the site sends one every 4 h",
    };
  }
  if (now - at(lastTry(newest)) >= CANARY_STALE_MS) {
    return {
      level: "attention",
      role,
      note: `No mail check since ${clock(lastTry(newest))}`,
      summary: `The site stopped checking its mail: the last check was at ${clock(lastTry(newest))}`,
    };
  }
  return {
    level: "ok",
    role,
    note:
      n.ok === 0
        ? "No visitor message this week"
        : `${plural(n.ok, "visitor message", "visitor messages")} notified this week`,
  };
}

function resendHop(
  s: MailSend | null,
  contact: string,
  deliveryEvents: boolean,
  now: number,
  clock: Clock,
  changes: number[],
): EmailHopStatus {
  const role = "sends";
  // Nothing sent yet (a site just deployed): no evidence either way — worth
  // knowing, not a grey "can't vouch" over the whole report.
  if (s === null)
    return {
      level: "info",
      role,
      note: "Nothing sent yet — the first mail check goes out within 4 h",
    };
  if (s.sendState === "not-configured") {
    return {
      level: "attention",
      role,
      note: "The site has no Resend key",
      summary: "The site can't send email: no Resend key is approved for it",
    };
  }
  if (s.sendState === "failed") {
    return {
      level: "critical",
      role,
      note: `Refused: ${s.sendError ?? "no reason given"}`,
      summary: `Resend refused the site's email: ${s.sendError ?? "no reason given"}`,
    };
  }
  const when = s.deliveryAt === null ? "" : ` ${clock(s.deliveryAt)}`;
  const detail = s.deliveryDetail === null ? "" : `: ${s.deliveryDetail}`;
  switch (s.delivery) {
    case "bounced":
      return {
        level: "critical",
        role,
        note: `Bounced${when}${detail}`,
        summary: `Mail to ${contact} bounced${when}`,
      };
    case "suppressed":
      return {
        level: "critical",
        role,
        note: `Refuses ${contact} — suppressed`,
        summary: `${contact} is on Resend's suppression list: nothing is sent to it`,
      };
    case "complained":
      return {
        level: "critical",
        role,
        note: `Marked as spam${when}`,
        summary: `Mail to ${contact} was reported as spam${when}`,
      };
    case "failed":
      return {
        level: "critical",
        role,
        note: `Failed${when}${detail}`,
        summary: `Resend could not send to ${contact}${when}`,
      };
    case "delayed": {
      const since = at(s.deliveryAt ?? s.sentAt);
      const alarm = since + DELAYED_ALARM_MS;
      changes.push(alarm);
      return {
        level: now >= alarm ? "critical" : "attention",
        role,
        note: `Retrying since${when}${detail}`,
        summary: `Delivery to ${contact} delayed since${when} — Resend is retrying`,
      };
    }
    case "delivered":
      return { level: "ok", role, note: `Delivered${when}` };
    case null:
      break;
  }
  const accepted =
    s.sentAt === null ? "Accepted" : `Accepted ${clock(s.sentAt)}`;
  return deliveryEvents
    ? { level: "ok", role, note: accepted }
    : {
        level: "info",
        role,
        note: `${accepted} · delivery events not set up`,
        summary:
          "Resend's delivery events aren't set up: a bounce would go unseen",
      };
}

function domainOf(contact: string): string {
  return contact.slice(contact.indexOf("@") + 1);
}

function mxHop(r: MailRouting | null, contact: string): EmailHopStatus {
  const role = "DNS";
  if (r === null) return { level: "unknown", role, note: "Not checked yet" };
  if (r.mx.kind === "failed") {
    return {
      level: "unknown",
      role,
      note: `Couldn't look it up: ${r.mx.message}`,
    };
  }
  const v = r.mx.verdict;
  const domain = domainOf(contact);
  switch (v.kind) {
    case "none":
      return {
        level: "critical",
        role,
        note: "No MX record",
        summary: `${domain} has no MX record: mail to it bounces`,
      };
    case "elsewhere":
      return {
        level: "critical",
        role,
        note: `Points at ${v.others.join(", ")}`,
        summary: `Mail to @${domain} goes to ${v.others[0]}, not Cloudflare Email Routing`,
      };
    case "cloudflare":
      return r.spf === false
        ? {
            level: "attention",
            role,
            note: `${v.hosts[0]} · SPF lacks Cloudflare's include`,
            summary: `${domain}'s SPF record doesn't include Cloudflare's: forwarded mail is more likely to land in Spam`,
          }
        : {
            level: "ok",
            role,
            note:
              r.spf === null
                ? `${v.hosts[0] ?? "Cloudflare"} · SPF couldn't be read`
                : (v.hosts[0] ?? "Cloudflare"),
          };
  }
}

function routingHop(r: MailRouting | null, contact: string): EmailHopStatus {
  const role = "forwards";
  if (r === null) return { level: "unknown", role, note: "Not checked yet" };
  if (r.mx.kind !== "read" || r.mx.verdict.kind !== "cloudflare") {
    return {
      level: "unknown",
      role,
      note: "Skipped — the MX doesn't point here",
    };
  }
  const cf = r.cloudflare;
  switch (cf.kind) {
    case "not-connected":
      return {
        level: "unknown",
        role,
        note: "Connect Cloudflare to check the rule",
      };
    case "no-zone":
      return {
        level: "unknown",
        role,
        note: `The Cloudflare token reads no zone for ${domainOf(contact)}`,
      };
    case "refused":
      return {
        level: "unknown",
        role,
        note: `Cloudflare refused: ${cf.message}`,
      };
    case "read":
      break;
  }
  const route = cf.route;
  switch (route.kind) {
    case "forward":
      return {
        level: "ok",
        role,
        note: `${contact} → ${route.to.join(", ")}${route.by === "catch-all" ? " (catch-all)" : ""}`,
      };
    case "worker":
      return { level: "ok", role, note: `${contact} → a Worker` };
    case "dropped":
      return {
        level: "critical",
        role,
        note: `${contact} is dropped by the ${route.by === "rule" ? "address rule" : "catch-all"}`,
        summary: `Cloudflare drops mail to ${contact}`,
      };
    case "nowhere":
      return route.why === "routing-disabled"
        ? {
            level: "critical",
            role,
            note: "Email Routing is off",
            summary: `Cloudflare Email Routing is off for ${domainOf(contact)}: the MX answers 550`,
          }
        : {
            level: "critical",
            role,
            note: `No rule for ${contact}, catch-all Disabled`,
            summary: `Cloudflare has nowhere to send ${contact}: the MX answers 550`,
          };
  }
}

/**
 * The routing facts say mail cannot get past the MX or the rule: the MX
 * points elsewhere or nowhere, or the rule sends the address nowhere. A
 * check that did not arrive then never reached Gmail — the cause is upstream.
 */
function routingBroken(r: MailRouting | null): boolean {
  if (r === null) return false;
  if (r.mx.kind === "read" && r.mx.verdict.kind !== "cloudflare") return true;
  if (r.cloudflare.kind !== "read") return false;
  const k = r.cloudflare.route.kind;
  return k === "nowhere" || k === "dropped";
}

/** The address the contact's mail is forwarded to, when the routing read says. */
function forwardsTo(r: MailRouting | null): string[] | null {
  if (r === null || r.cloudflare.kind !== "read") return null;
  return r.cloudflare.route.kind === "forward" ? r.cloudflare.route.to : null;
}

function gmailHop(
  state: Extract<SiteMailFlowState, { kind: "site" }>,
  mail: MailReach,
  now: number,
  clock: Clock,
): EmailHopStatus {
  const role = mail.kind === "connected" ? mail.address : undefined;
  const base = role === undefined ? {} : { role };
  if (state.canaries.length === 0)
    return { level: "info", ...base, note: "No mail check yet" };
  const judged = state.canaries.find((c) => settled(c, now));
  if (judged === undefined) return { level: "pending" };
  if (judged.arrival !== null) {
    const arrived = { ...judged, arrival: judged.arrival };
    return judged.arrival.mailbox === "inbox"
      ? {
          level: "ok",
          ...base,
          note: `Inbox · ${roundTrip(arrived)} round trip`,
          summary: `Mail check in Inbox · ${roundTrip(arrived)} round trip · ${clock(judged.arrival.seenAt)}`,
        }
      : {
          level: "attention",
          ...base,
          note: "Put in Spam",
          summary: `Mail to ${state.contact} lands in Gmail's Spam`,
        };
  }
  if (neverReached(judged) || routingBroken(state.routing))
    return { level: "unknown", ...base, note: "Never reached" };
  if (mail.kind === "pending") return { level: "pending" };
  if (mail.kind === "unreadable")
    return { level: "unknown", note: `Can't look — ${mail.why}` };
  const to = forwardsTo(state.routing);
  if (
    to !== null &&
    !to.some((a) => a.toLowerCase() === mail.address.toLowerCase())
  ) {
    return {
      level: "unknown",
      ...base,
      note: `${state.contact} forwards to ${to.join(", ")}; the Mail app reads ${mail.address}`,
    };
  }
  return {
    level: "critical",
    ...base,
    note: "Not in Inbox or Spam after 15 min",
    summary: `The mail check sent ${clock(judged.sentAt ?? judged.createdAt)} never arrived`,
  };
}

function missedLine(
  ask: Extract<Ask, { kind: "missed" }>,
  clock: Clock,
): string {
  return ask.why === "not-sent"
    ? `The site never sent the mail check asked for at ${clock(ask.askedAt)}`
    : `The mail check asked for at ${clock(ask.askedAt)} never came back from the site`;
}
