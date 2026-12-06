-- Custom SQL migration file, put your code below! --
-- migration: 20261206_213240__analytics_rollup_pending_backfill --
-- Every day whose raw visits are still kept is marked changed since its
-- rollup, so the next nightly run re-sums it exactly: the 2-day re-roll it
-- replaces missed hits landing later on an older visit (Nov 19 on equin.ai:
-- 14,385 pageviews stored vs 14,428 raw), and days summed before 2026-11-15
-- still hold wall-clock durations. Until then the report reads these days from
-- raw rows. Days within a few days of the 90-day raw window's edge are left
-- as they are, so the retention sweep (which refuses a changed day) never
-- meets one before the rollup has re-summed it.
INSERT INTO "analytics_visits_changed_days" ("day", "changed_xid")
SELECT DISTINCT "day", pg_current_xact_id()::text::bigint FROM "analytics_visits"
WHERE "day" > (now() AT TIME ZONE 'UTC')::date - 85
ON CONFLICT ("day") DO NOTHING;
