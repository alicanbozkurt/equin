import { defineMirrorSet } from "@plugins/database/plugins/table-mirror/plugins/source/server";
import { SITE_SUBSCRIBERS_MIRROR_SET_ID } from "../../core";
import { siteSubscribers } from "./tables";

/**
 * The `site_subscribers` mirror set: what the deploy app copies from a
 * deployed site's box (`apps/deploy/site-mirror`) to list its subscribers
 * locally — re-subscribes as changes, the spam sweep's deletes as tombstones.
 * The salted IP hash and the unsubscribe token stay on the box.
 */
export const siteSubscribersMirror = defineMirrorSet({
  id: SITE_SUBSCRIBERS_MIRROR_SET_ID,
  tables: [siteSubscribers],
  omit: [siteSubscribers.ipHash, siteSubscribers.unsubscribeToken],
});
