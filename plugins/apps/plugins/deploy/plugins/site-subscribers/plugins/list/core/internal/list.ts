import { nullable } from "@plugins/fields/core";
import { dateField } from "@plugins/fields/plugins/date/plugins/config/core";
import {
  enumTextField,
  textField,
} from "@plugins/fields/plugins/text/plugins/config/core";
import {
  liveCollection,
  type LiveRowsCollection,
} from "@plugins/network/plugins/live/core";
import {
  SUBSCRIBE_SOURCES,
  SUBSCRIBER_VERDICTS,
} from "@plugins/apps/plugins/deploy/plugins/site-subscribers/plugins/intake/core";
import { VISITOR_SPAM_REASONS } from "@plugins/apps/plugins/deploy/plugins/visitor-guard/core";

/**
 * Where an address stands, derived in SQL from the intake's columns: `spam`
 * (the intake filed it away), `unsubscribed` (accepted, then left — phase 2's
 * unsubscribe link sets `unsubscribed_at`), else `subscribed`. One field, so a
 * view, a filter and the Overview's count each name the state instead of
 * restating its two-column rule.
 */
export const SUBSCRIBER_STATUSES = [
  "subscribed",
  "unsubscribed",
  "spam",
] as const;
export type SubscriberStatus = (typeof SUBSCRIBER_STATUSES)[number];

// The fields of one address, as the list shows, filters and searches them.
// `deploymentId` is the scope every read states
// (`scoped({ where: { deploymentId } })`), which only a listed field can be.
const SITE_SUBSCRIBER_FIELDS = {
  email: textField({ label: "Email", primary: true }),
  source: enumTextField(SUBSCRIBE_SOURCES, {
    label: "Source",
    options: {
      footer: { label: "Footer", variant: "muted" },
      home: { label: "Homepage", variant: "muted" },
      contact: { label: "Contact form", variant: "muted" },
    },
  }),
  page: textField({ label: "Page" }),
  createdAt: dateField({ label: "Subscribed" }),
  status: enumTextField(SUBSCRIBER_STATUSES, {
    label: "Status",
    options: {
      subscribed: { label: "Subscribed", variant: "success" },
      unsubscribed: { label: "Unsubscribed", variant: "muted" },
      spam: { label: "Spam", variant: "muted" },
    },
  }),
  /** Set exactly when the intake filed the signup as spam. */
  spamReason: nullable(
    enumTextField(VISITOR_SPAM_REASONS, {
      label: "Spam reason",
      options: {
        honeypot: { label: "Hidden field filled", variant: "attention" },
        "too-fast": { label: "Too fast", variant: "attention" },
        "bot-user-agent": { label: "Bot", variant: "attention" },
      },
    }),
  ),
  deploymentId: textField({ label: "Site" }),
};

// On the row, in no list.
const SITE_SUBSCRIBER_CARRIED = {
  /** `<deploymentId>/<subscriberId>` (`siteSubscriberRowId`): one id across every site's copy. */
  id: textField(),
  /** The intake's own id (`sub-…`). */
  subscriberId: textField(),
  host: textField(),
  verdict: enumTextField(SUBSCRIBER_VERDICTS),
  /** When the address left the list; null while subscribed. */
  unsubscribedAt: nullable(dateField()),
};

/** How many addresses one window of {@link siteSubscribersList} holds at most. */
export const SITE_SUBSCRIBERS_LIST_MAX_LIMIT = 200;

/**
 * A deployed site's product-updates subscribers, read from this computer's
 * copy of the site's `site_subscribers` (`apps/deploy/site-mirror`, the
 * intake's `site_subscribers` mirror set): a live window, newest first, cut on
 * `(createdAt, id)` and read as key-range pages — every address the box holds,
 * searched and filtered in SQL, with no cap past the paging. Served external
 * (the copy lives in a per-replica schema outside the change feed), notified
 * whenever a sync applies a page. Every read names one deployment
 * (`where: { deploymentId }`).
 */
export const siteSubscribersList = liveCollection(
  "deploy-site-subscribers.list",
  {
    fields: SITE_SUBSCRIBER_FIELDS,
    carry: { fields: SITE_SUBSCRIBER_CARRIED },
    id: "id",
    sortable: ["createdAt"],
    default: { orderBy: [["createdAt", "desc"]], limit: 50 },
    maxLimit: SITE_SUBSCRIBERS_LIST_MAX_LIMIT,
    count: true,
  },
);

/** One address: a row of {@link siteSubscribersList}. */
export type SiteSubscriberRow =
  typeof siteSubscribersList extends LiveRowsCollection<infer R> ? R : never;

/**
 * An address's row id: its deployment, then the intake's id. The `:rows` read
 * carries ids alone, so the id names which site's copy to read; within one
 * deployment it orders exactly as the subscriber id does (one shared prefix).
 */
export function siteSubscriberRowId(
  deploymentId: string,
  subscriberId: string,
): string {
  return `${deploymentId}/${subscriberId}`;
}

/** The two halves of a {@link siteSubscriberRowId}; throws on anything else. */
export function parseSiteSubscriberRowId(id: string): {
  deploymentId: string;
  subscriberId: string;
} {
  const slash = id.indexOf("/");
  if (
    slash <= 0 ||
    slash === id.length - 1 ||
    id.indexOf("/", slash + 1) !== -1
  ) {
    throw new Error(
      `deploy-site-subscribers.list: "${id}" is not a <deploymentId>/<subscriberId> row id`,
    );
  }
  return {
    deploymentId: id.slice(0, slash),
    subscriberId: id.slice(slash + 1),
  };
}
