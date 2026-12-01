import { symbol, type IconRef } from "@plugins/ui/plugins/icons/core";

// The built-in bundles (Mail v2 design, "Decided": per-feature picks of
// Dec 1): every message that does not need you sits in exactly one. A Gmail
// user label acting as a bundle is one too (`l:<labelId>`, `labelBundle`).

export const MAIL_BUNDLE_IDS = [
  "code",
  "going-out",
  "reading",
  "purchases",
  "money",
  "account",
  "social",
  "updates",
] as const;
export type MailBundleId = (typeof MAIL_BUNDLE_IDS)[number];

export type MailBundle = {
  id: MailBundleId;
  label: string;
  /** One line for the model's bundle list (stage 2) and the bundle's tooltip. */
  description: string;
  icon: IconRef;
};

export const MAIL_BUNDLES: readonly MailBundle[] = [
  {
    id: "code",
    label: "Code",
    description:
      "Code hosting and packages: pull requests, issues, CI, releases, package publishes.",
    icon: symbol("code"),
  },
  {
    id: "going-out",
    label: "Going out",
    description:
      "Shows, classes, ticketing, venues and social events: offers, programmes, reminders.",
    icon: symbol("celebration"),
  },
  {
    id: "reading",
    label: "Reading",
    description: "News, newsletters, blogs and digests to read.",
    icon: symbol("article"),
  },
  {
    id: "purchases",
    label: "Purchases",
    description: "Orders, receipts, deliveries, rentals and trips paid for.",
    icon: symbol("shopping-bag"),
  },
  {
    id: "money",
    label: "Money",
    description:
      "Bank, brokerage, budgeting, insurance and health accounts: statements and summaries.",
    icon: symbol("account-balance"),
  },
  {
    id: "account",
    label: "Account & security",
    description:
      "Account notices: sign-ins, security, subscriptions renewing, terms and privacy updates.",
    icon: symbol("shield"),
  },
  {
    id: "social",
    label: "Social",
    description: "Social networks and communities: notifications and digests.",
    icon: symbol("group"),
  },
  {
    id: "updates",
    label: "Updates",
    description: "Everything else automated: promotions and product updates.",
    icon: symbol("campaign"),
  },
];

const LABEL_PREFIX = "l:";

/** The bundle a bundled Gmail label gives: `l:<labelId>`. */
export function labelBundle(labelId: string): string {
  return `${LABEL_PREFIX}${labelId}`;
}

/** The label a bundle value names, or null for a built-in bundle. */
export function labelOfBundle(bundle: string): string | null {
  return bundle.startsWith(LABEL_PREFIX)
    ? bundle.slice(LABEL_PREFIX.length)
    : null;
}
