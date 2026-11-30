import { defineIdKind, type IdOf } from "@plugins/ids/core";

/** One address a visitor subscribed to a deployed site's updates (`site_subscribers.id`). */
export const siteSubscriberIdKind = defineIdKind({
  prefix: "sub",
  label: "Site subscriber",
});

export type SiteSubscriberId = IdOf<typeof siteSubscriberIdKind>;
