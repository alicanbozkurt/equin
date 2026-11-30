export { siteSubscriberIdKind } from "./internal/id-kinds";
export type { SiteSubscriberId } from "./internal/id-kinds";
export {
  MAX_SUBSCRIBE_BODY_BYTES,
  MAX_SUBSCRIBER_EMAIL_LENGTH,
  SUBSCRIBE_SOURCES,
  SubscribeBodySchema,
  SubscribeResponseSchema,
  SubscribeSourceSchema,
} from "./internal/subscribe";
export type {
  SubscribeBody,
  SubscribeResponse,
  SubscribeSource,
} from "./internal/subscribe";
export {
  SUBSCRIBER_SPAM_RETENTION_DAYS,
  SUBSCRIBER_VERDICTS,
  SubscriberVerdictSchema,
} from "./internal/record";
export type { SubscriberVerdict } from "./internal/record";
export { subscribeEndpoint } from "./internal/endpoints";
export { SITE_SUBSCRIBERS_MIRROR_SET_ID } from "./internal/mirror-set";
