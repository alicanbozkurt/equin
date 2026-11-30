import { eq } from "drizzle-orm";
import { defineRetention } from "@plugins/infra/plugins/retention/server";
import { SUBSCRIBER_SPAM_RETENTION_DAYS } from "../../core";
import { siteSubscribers } from "./tables";

/** The rows the sweep may delete: spam only — subscribers are kept. */
export const SPAM_ONLY = eq(siteSubscribers.verdict, "spam");

/**
 * Spam goes after {@link SUBSCRIBER_SPAM_RETENTION_DAYS}; a subscriber is
 * never swept. `perWorktree: true` because a deployed release is never main,
 * and only perWorktree crons install there.
 */
export const siteSubscribersSpamRetention = defineRetention({
  table: siteSubscribers,
  column: "createdAt",
  ttlDays: SUBSCRIBER_SPAM_RETENTION_DAYS,
  perWorktree: true,
  where: SPAM_ONLY,
});
