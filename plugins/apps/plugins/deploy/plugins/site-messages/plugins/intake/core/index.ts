export { siteMessageIdKind } from "./internal/id-kinds";
export type { SiteMessageId } from "./internal/id-kinds";
export { RESEND_API_KEY } from "./internal/secret";
export {
  MAX_MESSAGE_LENGTH,
  MAX_REPLY_TO_LENGTH,
  MAX_SITE_MESSAGE_BODY_BYTES,
  SiteMessageBodySchema,
  SiteMessageResponseSchema,
} from "./internal/message";
export type { SiteMessageBody, SiteMessageResponse } from "./internal/message";
export {
  NOTIFY_STATES,
  NotifyStateSchema,
  SITE_MESSAGE_VERDICTS,
  SPAM_RETENTION_DAYS,
  SiteMessageVerdictSchema,
} from "./internal/record";
export type { NotifyState, SiteMessageVerdict } from "./internal/record";
export { sendSiteMessageEndpoint } from "./internal/endpoints";
export { SITE_MESSAGES_MIRROR_SET_ID } from "./internal/mirror-set";
