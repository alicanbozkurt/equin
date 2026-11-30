export {
  rateDecision,
  rateLookbackMs,
  retryWaitText,
} from "./internal/rate-limit";
export type { RateDecision, RateWindow } from "./internal/rate-limit";
export {
  MAX_HONEYPOT_LENGTH,
  MAX_VISITOR_ELAPSED_MS,
  MIN_HUMAN_ELAPSED_MS,
  VISITOR_SPAM_REASONS,
  VisitorElapsedMsSchema,
  VisitorHoneypotSchema,
  VisitorSpamReasonSchema,
} from "./internal/spam";
export type { VisitorClassification, VisitorSpamReason } from "./internal/spam";
