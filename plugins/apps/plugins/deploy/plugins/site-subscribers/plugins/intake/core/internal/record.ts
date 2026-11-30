import { z } from "zod";

export const SUBSCRIBER_VERDICTS = ["accepted", "spam"] as const;
export const SubscriberVerdictSchema = z.enum(SUBSCRIBER_VERDICTS);
export type SubscriberVerdict = z.infer<typeof SubscriberVerdictSchema>;

/** Spam rows are deleted this many days after they arrive; accepted ones are kept. */
export const SUBSCRIBER_SPAM_RETENTION_DAYS = 30;
