import { db } from "@plugins/database/server";
import { implement } from "@plugins/infra/plugins/endpoints/server";
import {
  capBodySize,
  requestClientIp,
} from "@plugins/apps/plugins/deploy/plugins/analytics/plugins/host-only/server";
import { MAX_SUBSCRIBE_BODY_BYTES, subscribeEndpoint } from "../../core";
import { recordSubscription } from "./intake";

export const handleSubscribe = capBodySize(
  MAX_SUBSCRIBE_BODY_BYTES,
  implement(subscribeEndpoint, ({ body, req }) =>
    recordSubscription(db, body, {
      ip: requestClientIp(req),
      userAgent: req.headers.get("user-agent") ?? "",
      now: new Date(),
    }),
  ),
);
