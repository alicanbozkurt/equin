import type { LiveDecodedCountQuery } from "@plugins/network/plugins/live/core";
import { serveCollection } from "@plugins/network/plugins/live/server";
import {
  tableMirrorReplicas,
  type ReplicaTx,
} from "@plugins/database/plugins/table-mirror/plugins/replica/server";
import {
  onSiteMirrorApplied,
  readSiteMirror,
} from "@plugins/apps/plugins/deploy/plugins/site-mirror/plugins/pull/server";
import { SITE_SUBSCRIBERS_MIRROR_SET_ID } from "@plugins/apps/plugins/deploy/plugins/site-subscribers/plugins/intake/core";
import { siteSubscribers } from "@plugins/apps/plugins/deploy/plugins/site-subscribers/plugins/intake/server";
import { siteSubscribersList, type SiteSubscriberRow } from "../../core";
import {
  deploymentOf,
  readListCount,
  readListGroups,
  readListRows,
  readListWindow,
  subscriberIdsByDeployment,
} from "./reads";

// The list's questions (`reads.ts`), answered over this computer's copy of
// one site's `site_subscribers` — site-mirror's replica of the intake's mirror
// set, read in a snapshot whose search_path is the copy's schema.

/** The copy of one deployment's subscribers, read with `fn` — loud while no whole copy is in place. */
async function onCopy<T>(
  deploymentId: string,
  fn: (tx: ReplicaTx) => Promise<T>,
): Promise<T> {
  const read = await readSiteMirror(
    deploymentId,
    SITE_SUBSCRIBERS_MIRROR_SET_ID,
    fn,
  );
  if (!read.ready) {
    // The list mounts only once `site-mirror.status` says the copy is in
    // place, so reaching here is a read that raced a reset copy.
    throw new Error(
      `deploy-site-subscribers.list: ${deploymentId}'s copy of its subscribers is not readable yet (${read.phase})`,
    );
  }
  return read.value;
}

export const siteSubscribersListServed = serveCollection(siteSubscribersList, {
  source: "external",
  changes: "notified",
  // What the answers read: the copy's `site_subscribers` (named as the
  // intake's own — the replica schema holds it under the same name) and the
  // replica's state row. Every change to either arrives through the replica's
  // NOTIFY (`whileSubscribed` below), in the transaction that applied it —
  // never through the change feed, which does not cover the replica schema.
  reads: {
    tables: [],
    reason: "a site's copy of its subscribers, read through its replica",
    notified: {
      relations: [tableMirrorReplicas, siteSubscribers],
      reason:
        "the copy (and whether it is whole) moves only when a pull applies a page, which the replica announces (onReplicaApplied)",
    },
  },
  window: async (q) => {
    const scope = deploymentOf(q.where);
    if (scope.kind === "none") return [];
    return onCopy(scope.id, (tx) => readListWindow(tx, scope.id, q));
  },
  rows: async (ids) => {
    const out: SiteSubscriberRow[] = [];
    for (const [deploymentId, subscriberIds] of subscriberIdsByDeployment(
      ids,
    )) {
      out.push(
        ...(await onCopy(deploymentId, (tx) =>
          readListRows(tx, deploymentId, subscriberIds),
        )),
      );
    }
    return out;
  },
  groups: async (q) => {
    const scope = deploymentOf(q.where);
    if (scope.kind === "none") return [];
    return onCopy(scope.id, (tx) => readListGroups(tx, scope.id, q));
  },
  count: async (q: LiveDecodedCountQuery) => {
    const scope = deploymentOf(q.where);
    if (scope.kind === "none") return 0;
    return onCopy(scope.id, (tx) => readListCount(tx, scope.id, q.where));
  },
  keyText: { createdAt: (d: Date) => d.toISOString() },
  // A sync that applied a page of any site's copy re-reads every held tuple
  // (each diffed by key); a burst of pages costs one re-read a second.
  whileSubscribed: (notify) =>
    onSiteMirrorApplied({ setId: SITE_SUBSCRIBERS_MIRROR_SET_ID }, () =>
      notify(),
    ),
  throttleMs: 1000,
});
