export { siteMailSendIdKind, siteMessageIdKind } from "./internal/id-kinds";
export type { SiteMailSendId, SiteMessageId } from "./internal/id-kinds";
export { RESEND_API_KEY, RESEND_WEBHOOK_SECRET } from "./internal/secret";
export {
  MAIL_DELIVERIES,
  MAIL_DELIVERY_PROBLEMS,
  MAIL_SEND_RETENTION_DAYS,
  MAIL_SEND_TAG,
  MailDeliverySchema,
  SITE_MAIL_PURPOSES,
  SiteMailPurposeSchema,
  canarySendIdOfSubject,
  canarySubject,
} from "./internal/mail-send";
export type { MailDelivery, SiteMailPurpose } from "./internal/mail-send";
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
export {
  MAX_RESEND_EVENT_BODY_BYTES,
  resendEventsEndpoint,
  sendSiteMessageEndpoint,
} from "./internal/endpoints";
export {
  SITE_MAIL_SENDS_MIRROR_SET_ID,
  SITE_MESSAGES_MIRROR_SET_ID,
} from "./internal/mirror-set";
export {
  MAIL_CHECK_ASK_COOLDOWN_MS,
  MAIL_CHECKS_PER_DAY_MAX,
  MAIL_CHECK_PENDING_MAX_MS,
  MailCheckAskAnswerSchema,
  askMailCheckEndpoint,
} from "./internal/mail-check-ask";
export type { MailCheckAskAnswer } from "./internal/mail-check-ask";
