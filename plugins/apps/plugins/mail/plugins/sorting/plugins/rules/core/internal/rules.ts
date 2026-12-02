import type { MailSortRule } from "@plugins/apps/plugins/mail/plugins/sorting/core";

// The built-in sender rules (Mail v2 design §1, stage 1): well-known senders
// whose mail goes to a bundle with no model call. Seeded from the 90-day
// audit's top sender domains (block-09968e82, "Where it comes from"), kept to
// senders whose mail is the same kind every time. A rule with `extract`
// expects a fact (a code, a booking, a delivery, a security alert), so its
// mail still goes through stage 2, which decides whether it needs you.
//
// Not here: anything a person writes from (gmail.com, …), and senders whose
// mail mixes kinds unpredictably — the model sorts those.

export const MAIL_BUILT_IN_RULES: readonly MailSortRule[] = [
  // ── Code ──
  {
    id: "github",
    match: { fromDomain: ["github.com"] },
    bundle: "code",
    extract: "pr",
  },
  { id: "npm", match: { fromDomain: ["npmjs.com"] }, bundle: "code" },
  {
    id: "gitlab",
    match: { fromDomain: ["gitlab.com"] },
    bundle: "code",
    extract: "pr",
  },
  // ── Reading ──
  {
    id: "substack",
    match: { fromDomain: ["substack.com"] },
    bundle: "reading",
  },
  { id: "kessel", match: { fromDomain: ["kessel.media"] }, bundle: "reading" },
  { id: "medium", match: { fromDomain: ["medium.com"] }, bundle: "reading" },
  // ── Social ──
  {
    id: "facebook",
    match: { fromDomain: ["facebookmail.com"] },
    bundle: "social",
  },
  { id: "linkedin", match: { fromDomain: ["linkedin.com"] }, bundle: "social" },
  // A person's message relayed by LinkedIn (InMail, a reply to one): an
  // address beats the domain rule above.
  {
    id: "linkedin-messages",
    match: {
      fromAddress: ["hit-reply@linkedin.com", "inmail-hit-reply@linkedin.com"],
    },
    bundle: "social",
    relaysPeople: true,
  },
  // Strava's own notifications only: mail@engage.strava.com sends kudos
  // and its marketing alike (a Black Friday sale sorted Social on the real
  // account, 2026-12-01), so the model sorts that address.
  {
    id: "strava",
    match: { fromAddress: ["no-reply@strava.com"] },
    bundle: "social",
  },
  { id: "chess", match: { fromDomain: ["chess.com"] }, bundle: "social" },
  { id: "meetup", match: { fromDomain: ["meetup.com"] }, bundle: "social" },
  // ── Money ──
  { id: "linxo", match: { fromDomain: ["linxo.com"] }, bundle: "money" },
  {
    id: "boursobank",
    match: { fromDomain: ["boursobank.com"] },
    bundle: "money",
    extract: "bill",
  },
  { id: "saxo", match: { fromDomain: ["home.saxo"] }, bundle: "money" },
  // ── Purchases ──
  {
    id: "amazon",
    match: { fromDomain: ["amazon.fr", "amazon.com"] },
    bundle: "purchases",
    extract: "delivery",
  },
  {
    id: "velib",
    match: { fromDomain: ["velib-metropole.fr"] },
    bundle: "purchases",
    extract: "receipt",
  },
  // ── Going out ──
  {
    id: "billetweb",
    match: { fromDomain: ["billetweb.fr"] },
    bundle: "going-out",
    extract: "booking",
  },
  {
    id: "shotgun",
    match: { fromDomain: ["tickets-shotgun.live"] },
    bundle: "going-out",
    extract: "booking",
  },
  {
    id: "deciplus",
    match: { fromDomain: ["deciplus.com"] },
    bundle: "going-out",
    extract: "booking",
  },
  {
    id: "ticketac",
    match: { fromDomain: ["ticketac.com"] },
    bundle: "going-out",
  },
  // ── Account & security ──
  {
    id: "google-account",
    match: { fromAddress: ["no-reply@accounts.google.com"] },
    bundle: "account",
    extract: "alert",
  },
  {
    id: "proton-notify",
    match: { fromDomain: ["notify.proton.me"] },
    bundle: "account",
  },
  {
    id: "proton-verify",
    match: { fromDomain: ["verify.proton.me"] },
    bundle: "account",
    extract: "code",
  },
];
