import { lt } from "drizzle-orm";
import { z } from "zod";
import { db } from "@plugins/database/server";
import { defineJob } from "@plugins/infra/plugins/jobs/server";
import { CONSENT_KEY_DAYS, addDays, utcDay } from "../../core";
import { daysToRollUp, rollupDay } from "./aggregate-sql";
import { firstIdentityDay, type AnalyticsDb } from "./collect";
import {
  analyticsConsentKeys,
  analyticsSalts,
  analyticsVisitorLinks,
} from "./tables";

/**
 * One rollup run as of `now`: sum every completed day that is not rolled up
 * ({@link daysToRollUp}) — never summed, or changed since: a visit is
 * attributed to the day it STARTED, so a visit running past midnight, or an
 * engagement beacon landing days later, changes a day already summed, and
 * marks it pending (`analytics_visits_changed_days`). Then delete every salt and
 * hash → visitor link older than the identity window, so a visitor absent
 * that long can never be linked again, and every consent key unused for
 * `CONSENT_KEY_DAYS` (its browser has forgotten it). Returns the days it
 * summed.
 */
export async function runRollup(
  dbx: AnalyticsDb,
  now: Date,
): Promise<{ days: string[] }> {
  const today = utcDay(now);
  const days = await daysToRollUp(dbx, today);
  for (const day of days) {
    await rollupDay(dbx, day);
  }
  const oldest = firstIdentityDay(today);
  await dbx.delete(analyticsSalts).where(lt(analyticsSalts.day, oldest));
  await dbx
    .delete(analyticsVisitorLinks)
    .where(lt(analyticsVisitorLinks.day, oldest));
  await dbx
    .delete(analyticsConsentKeys)
    .where(lt(analyticsConsentKeys.lastDay, addDays(today, -CONSENT_KEY_DAYS)));
  return { days };
}

/**
 * Nightly at 00:15 UTC, just after the salt's day ends.
 *
 * `perWorktree: true` is REQUIRED, not a dev convenience: a non-perWorktree
 * cron only installs when the backend is main (`isMain()`), and a deployed
 * release never is — without it the deployed site would never roll up, never
 * delete a salt, and the retention guard would (correctly) refuse to sweep.
 * Each worktree and each install has its own analytics tables, so there is
 * nothing shared to race over.
 */
export const analyticsRollupJob = defineJob({
  name: "analytics.rollup",
  description:
    "Summarizes each finished day's visits into totals and purges expired visitor-linking data.",
  // SQL only: a grouped INSERT … SELECT per day over indexed rows.
  hold: "instant",
  input: z.object({}),
  event: z.never(),
  dedup: "singleton",
  schedule: { cron: "15 0 * * *", perWorktree: true },
  async run() {
    await runRollup(db, new Date());
  },
});
