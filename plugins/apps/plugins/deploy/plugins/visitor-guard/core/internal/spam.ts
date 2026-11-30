import { z } from "zod";

/**
 * A person takes longer than this between opening a form and sending it; a
 * script posting the moment the page loads does not. Faster is spam.
 */
export const MIN_HUMAN_ELAPSED_MS = 3000;

/** Why a visitor's submission was filed as spam. */
export const VISITOR_SPAM_REASONS = [
  "honeypot",
  "too-fast",
  "bot-user-agent",
] as const;
export const VisitorSpamReasonSchema = z.enum(VISITOR_SPAM_REASONS);
export type VisitorSpamReason = z.infer<typeof VisitorSpamReasonSchema>;

/** What the classifier decided about one submission. */
export type VisitorClassification =
  { verdict: "accepted" } | { verdict: "spam"; reason: VisitorSpamReason };

/** Any honeypot value longer than this is malformed, not just filled. */
export const MAX_HONEYPOT_LENGTH = 256;
/** An `elapsedMs` above a day is a stuck tab or a lie; both are refused. */
export const MAX_VISITOR_ELAPSED_MS = 24 * 60 * 60 * 1000;

/**
 * The visually hidden `website` field a form posts. A person never sees it; a
 * bot that fills every input does — a non-empty value files the submission as
 * spam. A form always sends it (`""`).
 */
export const VisitorHoneypotSchema = z.string().max(MAX_HONEYPOT_LENGTH);

/** Milliseconds from the form opening to its send. */
export const VisitorElapsedMsSchema = z
  .number()
  .int()
  .min(0)
  .max(MAX_VISITOR_ELAPSED_MS);
