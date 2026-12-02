import { db } from "@plugins/database/server";
import { serveValue } from "@plugins/network/plugins/live/server";
import { CONTACT_EMAIL } from "@plugins/apps/plugins/website/plugins/shell/core";
import { siteMailFlowState } from "../../core";
import { readFlowState } from "./store";
import {
  siteMailCanaryArrivals,
  siteMailCheckAsks,
  siteMailFlowSends,
  siteMailRouting,
} from "./tables";

/**
 * `site-mail-flow.state`: re-read on every write of the sends (the sink),
 * the arrivals (the Mail cache's deriver) and the routing facts (the check).
 * A mail check's deadline needs no write: the value carries the instants,
 * and the reader arms a timer to the next one.
 */
export const siteMailFlowStateServed = serveValue(siteMailFlowState, {
  source: "db",
  reads: {
    tables: [
      siteMailFlowSends,
      siteMailCanaryArrivals,
      siteMailRouting,
      siteMailCheckAsks,
    ],
    reason:
      "the site's sends to its own address, where each mail check landed, and the domain's routing facts, and the newest mail check asked for from here",
  },
  loader: ({ today }) => readFlowState(db, CONTACT_EMAIL, today),
});
